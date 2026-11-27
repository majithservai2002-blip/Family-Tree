import React, { useEffect, useRef, useState } from 'react';
import { useScreenProtection } from '../services/screenProtection';
import type { PhotoFraming } from '../types/lineage';

interface ProtectedPortraitCanvasProps {
  src: string;
  alt: string;
  className?: string;
  framing?: PhotoFraming;
  fit?: 'cover' | 'contain';
  watermark?: boolean;
}

export const ProtectedPortraitCanvas: React.FC<ProtectedPortraitCanvasProps> = ({
  src,
  alt,
  className = '',
  framing,
  fit = 'cover',
  watermark = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const { redacted, viewerLabel } = useScreenProtection();

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      setLoadedSrc(src);
    };
    img.onerror = () => {
      if (!active) return;
      imgRef.current = null;
      setLoadedSrc(null);
    };
    img.src = src;
    return () => {
      active = false;
    };
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = loadedSrc === src ? imgRef.current : null;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (redacted) {
      const w = canvas.width || 400;
      const h = canvas.height || 500;
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#0f0d0b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(201, 174, 120, 0.45)';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, Math.max(10, w - 24), Math.max(10, h - 24));
      ctx.fillStyle = '#C9AE78';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.max(12, Math.round(w * 0.055))}px "IBM Plex Mono", monospace`;
      ctx.fillText('PROTECTED · REDACTED', w / 2, h / 2);
      return;
    }

    if (!img) return;
    const nw = img.naturalWidth || img.width || 400;
    const nh = img.naturalHeight || img.height || 500;

    if (fit === 'contain') {
      canvas.width = nw;
      canvas.height = nh;
      ctx.clearRect(0, 0, nw, nh);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, nw, nh);

      if (watermark) {
        ctx.save();
        ctx.fillStyle = 'rgba(229, 204, 148, 0.24)';
        ctx.font = `500 ${Math.max(13, Math.round(nw * 0.024))}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`PROTECTED ARCHIVE · ${viewerLabel}`, nw - 16, nh - 14);
        ctx.restore();
      }
      return;
    }

    // Cover-framed high-DPI 4:5 portrait draw
    const targetW = 480;
    const targetH = 600;
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = '#0c0b09';
    ctx.fillRect(0, 0, targetW, targetH);

    const coverScale = Math.max(targetW / nw, targetH / nh);
    const zoom = Math.max(1, Math.min(4, framing?.zoom ?? 1));
    const scale = coverScale * zoom;
    const drawnW = nw * scale;
    const drawnH = nh * scale;
    const fx = Math.max(0, Math.min(1, framing?.focalX ?? 0.5));
    const fy = Math.max(0, Math.min(1, framing?.focalY ?? 0.36));
    let dx = targetW / 2 - fx * drawnW;
    let dy = targetH / 2 - fy * drawnH;
    dx = Math.min(0, Math.max(targetW - drawnW, dx));
    dy = Math.min(0, Math.max(targetH - drawnH, dy));

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dx, dy, drawnW, drawnH);
  }, [src, loadedSrc, framing, fit, redacted, watermark, viewerLabel]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={alt}
      className={className}
      data-protected-canvas="true"
      data-redacted={redacted ? 'true' : 'false'}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    />
  );
};
