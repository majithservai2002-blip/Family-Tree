import * as THREE from 'three';
import { formatLifespan, getInitials } from '../engine/lineageGraph';
import { getMediaObjectUrl } from '../storage/archiveDb';
import type { LanguageCode, Person, PhotoFraming } from '../types/lineage';

const PORTRAIT_CANVAS_W = 800;
const PORTRAIT_CANVAS_H = 1020;
const NAMEPLATE_W = 992;
const NAMEPLATE_H = 280;
const PIP_W = 320;
const PIP_H = 92;

interface CachedTextureEntry {
  key: string;
  texture: THREE.CanvasTexture;
}

const textureCache = new Map<string, CachedTextureEntry>();
const nameplateCache = new Map<string, THREE.CanvasTexture>();
const pipCache = new Map<string, THREE.CanvasTexture>();
let maxAnisotropy = 8;

export function setTextureMaxAnisotropy(anisotropy: number): void {
  maxAnisotropy = Math.max(1, Math.min(16, anisotropy));
}

function buildPersonTextureKey(person: Person, lang: LanguageCode): string {
  if (person.photo) {
    const f = person.photo.framing;
    return `photo:${person.photo.assetId}:${f.focalX.toFixed(3)}:${f.focalY.toFixed(3)}:${f.zoom.toFixed(3)}`;
  }
  return `cameo:${lang}:${getInitials(person, lang)}:${formatLifespan(person, lang)}:${person.gender}`;
}

function configureCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  // Nearest-mip selection with full anisotropic filtering prevents cross-mip trilinear text blur on cards
  tex.minFilter = THREE.LinearMipmapNearestFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a museum-grade Ex-Libris monogram plate onto an offscreen canvas
 * when no photograph has been uploaded yet (supports Tamil and Latin graphemes).
 */
function renderArchivalCameoCanvas(person: Person, lang: LanguageCode): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_CANVAS_W;
  canvas.height = PORTRAIT_CANVAS_H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1D1A16';
  ctx.fillRect(0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);

  const rad = ctx.createRadialGradient(
    PORTRAIT_CANVAS_W * 0.5,
    PORTRAIT_CANVAS_H * 0.44,
    30,
    PORTRAIT_CANVAS_W * 0.5,
    PORTRAIT_CANVAS_H * 0.5,
    PORTRAIT_CANVAS_W * 0.78,
  );
  rad.addColorStop(0, 'rgba(201, 174, 120, 0.11)');
  rad.addColorStop(0.65, 'rgba(201, 174, 120, 0.02)');
  rad.addColorStop(1, 'rgba(10, 9, 8, 0.35)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);

  ctx.strokeStyle = 'rgba(201, 174, 120, 0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, PORTRAIT_CANVAS_W - 48, PORTRAIT_CANVAS_H - 48);

  ctx.strokeStyle = 'rgba(201, 174, 120, 0.2)';
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, PORTRAIT_CANVAS_W - 72, PORTRAIT_CANVAS_H - 72);

  const tickLen = 14;
  const corners = [
    [24, 24, 1, 1],
    [PORTRAIT_CANVAS_W - 24, 24, -1, 1],
    [24, PORTRAIT_CANVAS_H - 24, 1, -1],
    [PORTRAIT_CANVAS_W - 24, PORTRAIT_CANVAS_H - 24, -1, -1],
  ];
  ctx.strokeStyle = 'rgba(218, 194, 144, 0.65)';
  ctx.lineWidth = 2;
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 12, cy + dy * (12 + tickLen));
    ctx.lineTo(cx + dx * 12, cy + dy * 12);
    ctx.lineTo(cx + dx * (12 + tickLen), cy + dy * 12);
    ctx.stroke();
  }

  const centerX = PORTRAIT_CANVAS_W / 2;
  const centerY = PORTRAIT_CANVAS_H * 0.45;
  ctx.save();
  ctx.strokeStyle = 'rgba(201, 174, 120, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, 152, 198, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(201, 174, 120, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, 166, 212, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(201, 174, 120, 0.22)';
  ctx.beginPath();
  ctx.moveTo(centerX - 64, centerY + 72);
  ctx.lineTo(centerX + 64, centerY + 72);
  ctx.stroke();
  ctx.restore();

  const initials = getInitials(person, lang);
  const isTamilInitials = /[\u0B80-\u0BFF]/.test(initials);
  ctx.fillStyle = '#EFE8D8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = isTamilInitials
    ? '600 104px "Noto Serif Tamil", "Cormorant Garamond", Georgia, serif'
    : '600 132px "Cormorant Garamond", "Noto Serif Tamil", Georgia, serif';
  ctx.fillText(initials, centerX, centerY - 10);

  const yearLabel =
    person.birthYear !== undefined
      ? lang === 'ta'
        ? `பிறப்பு ${person.birthYear}`
        : `EST. ${person.birthYear}`
      : lang === 'ta'
        ? person.isLiving
          ? 'வாழும் பதிவு'
          : 'நினைவு'
        : person.isLiving
          ? 'ARCHIVE RECORD'
          : 'MEMORIAL';

  ctx.fillStyle = 'rgba(201, 174, 120, 0.85)';
  ctx.font = '500 22px "Noto Sans Tamil", "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(yearLabel, centerX, centerY + 112);

  ctx.fillStyle = 'rgba(174, 163, 145, 0.45)';
  ctx.font = '400 17px "Noto Sans Tamil", "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(
    lang === 'ta' ? 'குடும்ப மரபு ஆவணம்' : 'EX LIBRIS LINEAGE',
    centerX,
    PORTRAIT_CANVAS_H - 70,
  );

  return canvas;
}

function drawFramedPhotoToCanvas(
  img: HTMLImageElement,
  framing: PhotoFraming,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_CANVAS_W;
  canvas.height = PORTRAIT_CANVAS_H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;

  const coverScale = Math.max(PORTRAIT_CANVAS_W / imgW, PORTRAIT_CANVAS_H / imgH);
  const zoom = Math.max(1, Math.min(4, framing.zoom || 1));
  const scale = coverScale * zoom;

  const drawnW = imgW * scale;
  const drawnH = imgH * scale;

  const fx = Math.max(0, Math.min(1, framing.focalX ?? 0.5));
  const fy = Math.max(0, Math.min(1, framing.focalY ?? 0.36));

  let dx = PORTRAIT_CANVAS_W / 2 - fx * drawnW;
  let dy = PORTRAIT_CANVAS_H / 2 - fy * drawnH;

  dx = Math.min(0, Math.max(PORTRAIT_CANVAS_W - drawnW, dx));
  dy = Math.min(0, Math.max(PORTRAIT_CANVAS_H - drawnH, dy));

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, drawnW, drawnH);

  return canvas;
}

/**
 * Renders crisp HarfBuzz-shaped nameplate (Name + Dates ONLY; occupation strictly hidden from 3D view).
 */
export function resolveNameplateTexture(name: string, dates: string): THREE.CanvasTexture {
  const key = `${name}||${dates}`;
  const cached = nameplateCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = NAMEPLATE_W;
  canvas.height = NAMEPLATE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, NAMEPLATE_W, NAMEPLATE_H);

  // Exact portrait-frame matching dark semi-opaque plaque with golden-brown border & corner radius
  const padX = 6;
  const padY = 6;
  const boxW = NAMEPLATE_W - padX * 2;
  const boxH = NAMEPLATE_H - padY * 2;
  const radius = 40;
  ctx.beginPath();
  ctx.moveTo(padX + radius, padY);
  ctx.lineTo(padX + boxW - radius, padY);
  ctx.quadraticCurveTo(padX + boxW, padY, padX + boxW, padY + radius);
  ctx.lineTo(padX + boxW, padY + boxH - radius);
  ctx.quadraticCurveTo(padX + boxW, padY + boxH, padX + boxW - radius, padY + boxH);
  ctx.lineTo(padX + radius, padY + boxH);
  ctx.quadraticCurveTo(padX, padY + boxH, padX, padY + boxH - radius);
  ctx.lineTo(padX, padY + radius);
  ctx.quadraticCurveTo(padX, padY, padX + radius, padY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(20, 17, 14, 0.92)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(184, 148, 84, 0.92)';
  ctx.stroke();

  const hasTamil = /[\u0B80-\u0BFF]/.test(name);
  const maxLineWidth = NAMEPLATE_W - 76;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = hasTamil ? 58 : 70;
  ctx.font = `600 ${fontSize}px "Noto Serif Tamil", "Cormorant Garamond", Georgia, serif`;

  // Auto-fit slightly if name is unusually long
  while (ctx.measureText(name).width > maxLineWidth && fontSize > 40) {
    fontSize -= 4;
    ctx.font = `600 ${fontSize}px "Noto Serif Tamil", "Cormorant Garamond", Georgia, serif`;
  }

  const centerX = NAMEPLATE_W / 2;
  const centerY = NAMEPLATE_H / 2;

  // Dead-center vertically and horizontally (single or two-line name + birth/lifespan dates)
  if (ctx.measureText(name).width > maxLineWidth) {
    const words = name.split(/\s+/);
    const mid = Math.ceil(words.length / 2);
    const line1 = words.slice(0, mid).join(' ');
    const line2 = words.slice(mid).join(' ');
    const lineH = fontSize * 1.08;
    const dateFontSize = 38;
    const blockH = lineH * 2 + dateFontSize * 1.15;
    const topY = centerY - blockH / 2;

    ctx.fillStyle = '#FBF5EA';
    ctx.fillText(line1, centerX, topY + lineH * 0.5);
    ctx.fillText(line2, centerX, topY + lineH * 1.5);
    ctx.fillStyle = '#DFD0B4';
    ctx.font = `500 ${dateFontSize}px "Noto Sans Tamil", "IBM Plex Sans", sans-serif`;
    ctx.fillText(dates, centerX, topY + lineH * 2 + dateFontSize * 0.62);
  } else {
    const lineH = fontSize * 1.08;
    const dateFontSize = 40;
    const gap = 12;
    const blockH = lineH + gap + dateFontSize;
    const topY = centerY - blockH / 2;

    ctx.fillStyle = '#FBF5EA';
    ctx.fillText(name, centerX, topY + lineH * 0.5);
    ctx.fillStyle = '#DFD0B4';
    ctx.font = `500 ${dateFontSize}px "Noto Sans Tamil", "IBM Plex Sans", sans-serif`;
    ctx.fillText(dates, centerX, topY + lineH + gap + dateFontSize * 0.5);
  }

  const tex = configureCanvasTexture(canvas);
  nameplateCache.set(key, tex);
  return tex;
}

export function resolvePipTexture(label: string): THREE.CanvasTexture {
  const cached = pipCache.get(label);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = PIP_W;
  canvas.height = PIP_H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, PIP_W, PIP_H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#E5CC94';
  ctx.font = '600 42px "Noto Sans Tamil", "IBM Plex Sans", sans-serif';
  ctx.fillText(label, PIP_W / 2, PIP_H / 2 + 2);

  const tex = configureCanvasTexture(canvas);
  pipCache.set(label, tex);
  return tex;
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load portrait image'));
    img.src = url;
  });
}

export function resolvePersonTexture(
  person: Person,
  lang: LanguageCode,
  onAsyncReady: (texture: THREE.CanvasTexture) => void,
): THREE.CanvasTexture {
  const key = buildPersonTextureKey(person, lang);
  const cached = textureCache.get(person.id);
  if (cached && cached.key === key) {
    return cached.texture;
  }

  const cameoCanvas = renderArchivalCameoCanvas(person, lang);
  const immediateTex = configureCanvasTexture(cameoCanvas);

  if (cached) {
    cached.texture.dispose();
  }
  textureCache.set(person.id, {
    key: person.photo ? `pending:${key}` : key,
    texture: immediateTex,
  });

  if (person.photo) {
    const targetAssetId = person.photo.assetId;
    const framing = person.photo.framing;
    void (async () => {
      try {
        const objUrl = await getMediaObjectUrl(targetAssetId);
        if (!objUrl) return;
        const img = await loadImg(objUrl);
        const photoCanvas = drawFramedPhotoToCanvas(img, framing);
        const photoTex = configureCanvasTexture(photoCanvas);

        const prev = textureCache.get(person.id);
        if (prev) prev.texture.dispose();
        textureCache.set(person.id, { key, texture: photoTex });
        onAsyncReady(photoTex);
      } catch {
        // Keep archival cameo fallback
      }
    })();
  }

  return immediateTex;
}

export function invalidatePersonTexture(personId: string): void {
  const entry = textureCache.get(personId);
  if (entry) {
    entry.texture.dispose();
    textureCache.delete(personId);
  }
}

export function disposeAllPortraitTextures(): void {
  for (const entry of textureCache.values()) {
    entry.texture.dispose();
  }
  textureCache.clear();
  for (const tex of nameplateCache.values()) tex.dispose();
  nameplateCache.clear();
  for (const tex of pipCache.values()) tex.dispose();
  pipCache.clear();
}
