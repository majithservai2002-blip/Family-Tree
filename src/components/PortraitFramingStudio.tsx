import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Trash2, ZoomIn } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import { getMediaObjectUrl, processAndStorePortrait } from '../storage/archiveDb';
import type { LanguageCode, PhotoFraming, PhotoReference } from '../types/lineage';
import { ProtectedPortraitCanvas } from './ProtectedPortraitCanvas';

interface PortraitFramingStudioProps {
  lang?: LanguageCode;
  photo?: PhotoReference;
  initials: string;
  onChange: (nextPhoto: PhotoReference | undefined) => void;
}

const DEFAULT_FRAMING: PhotoFraming = {
  focalX: 0.5,
  focalY: 0.36,
  zoom: 1.0,
};

export const PortraitFramingStudio: React.FC<PortraitFramingStudioProps> = ({
  lang = 'en',
  photo,
  initials,
  onChange,
}) => {
  const t = getTranslations(lang);
  const [resolvedMedia, setResolvedMedia] = useState<{
    assetId: string;
    url: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draggingFrameRef = useRef<{
    startX: number;
    startY: number;
    origFocalX: number;
    origFocalY: number;
  } | null>(null);

  const assetId = photo?.assetId;
  useEffect(() => {
    let active = true;
    if (!assetId) return;
    void getMediaObjectUrl(assetId).then((url) => {
      if (active && url) {
        setResolvedMedia({ assetId, url });
      }
    });
    return () => {
      active = false;
    };
  }, [assetId]);

  const imageUrl = assetId && resolvedMedia?.assetId === assetId ? resolvedMedia.url : undefined;

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const ref = await processAndStorePortrait(file);
      onChange(ref);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setUploading(false);
    }
  };

  const updateFraming = (patch: Partial<PhotoFraming>) => {
    if (!photo) return;
    onChange({
      ...photo,
      framing: {
        ...photo.framing,
        ...patch,
      },
    });
  };

  const framing = photo?.framing ?? DEFAULT_FRAMING;

  const handleAperturePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!photo || !imageUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingFrameRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origFocalX: framing.focalX,
      origFocalY: framing.focalY,
    };
  };

  const handleAperturePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingFrameRef.current || !photo) return;
    const dx = e.clientX - draggingFrameRef.current.startX;
    const dy = e.clientY - draggingFrameRef.current.startY;
    const sensitivity = 0.0036 / Math.max(1, framing.zoom);
    const nextX = Math.max(0, Math.min(1, draggingFrameRef.current.origFocalX - dx * sensitivity));
    const nextY = Math.max(0, Math.min(1, draggingFrameRef.current.origFocalY - dy * sensitivity));
    updateFraming({ focalX: nextX, focalY: nextY });
  };

  const handleAperturePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingFrameRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      draggingFrameRef.current = null;
    }
  };

  return (
    <div className="framing-studio">
      <div
        className={`framing-studio__aperture ${dragOver ? 'is-drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onPointerDown={handleAperturePointerDown}
        onPointerMove={handleAperturePointerMove}
        onPointerUp={handleAperturePointerUp}
      >
        <div className="framing-studio__mat">
          {imageUrl ? (
            <ProtectedPortraitCanvas
              src={imageUrl}
              alt="Portrait preview"
              className="framing-studio__img"
              framing={framing}
              fit="cover"
            />
          ) : (
            <div className="framing-studio__empty" onClick={() => fileInputRef.current?.click()}>
              <span className="framing-studio__initials">{initials || '?'}</span>
              <span className="framing-studio__hint">
                <ImagePlus size={15} strokeWidth={1.5} />
                {t.dropPortraitHint}
              </span>
            </div>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        hidden
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {error && <p className="field-error">{error}</p>}

      <div className="framing-studio__actions">
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus size={14} strokeWidth={1.5} />
          {uploading ? '…' : photo ? t.replacePhoto : t.uploadPortrait}
        </button>

        {photo && (
          <>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              title={t.resetLabel}
              onClick={() => updateFraming(DEFAULT_FRAMING)}
            >
              <RotateCcw size={13} strokeWidth={1.5} />
              {t.resetLabel}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--danger-text"
              title={lang === 'ta' ? 'புகைப்படத்தை அகற்று' : 'Clear Photo'}
              onClick={() => onChange(undefined)}
            >
              <Trash2 size={13} strokeWidth={1.5} />
            </button>
          </>
        )}
      </div>

      {photo && (
        <div className="framing-studio__sliders">
          <div className="framing-studio__meta">
            <span>
              {photo.width} × {photo.height} px
            </span>
            <span>{t.dragSubjectHint}</span>
          </div>
          <label className="slider-row">
            <span className="slider-row__label">
              <ZoomIn size={13} strokeWidth={1.5} />
              {t.cropZoom}
            </span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={framing.zoom}
              onChange={(e) => updateFraming({ zoom: Number(e.target.value) })}
            />
            <span className="mono-num">{framing.zoom.toFixed(2)}×</span>
          </label>
        </div>
      )}
    </div>
  );
};
