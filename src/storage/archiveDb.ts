import { migrateArchiveSchema } from '../core/updateHooks';
import { generateId } from '../engine/lineageGraph';
import type {
  FamilyArchive,
  PendingSubmission,
  PhotoReference,
  PortableArchiveBundle,
  PrivatePhoneRecord,
} from '../types/lineage';

const DB_NAME = 'atelier-lineage-db';
const DB_VERSION = 3;
const STORE_ARCHIVES = 'archives';
const STORE_MEDIA = 'media';
const STORE_META = 'meta';
const STORE_SUBMISSIONS = 'submissions';
const STORE_PRIVATE_PHONES = 'privatePhones';
const ACTIVE_ARCHIVE_KEY = 'activeArchiveId';

interface StoredMediaRecord {
  assetId: string;
  mimeType: string;
  width: number;
  height: number;
  blob: Blob;
  createdAt: number;
}

const memoryArchives = new Map<string, FamilyArchive>();
const memoryMedia = new Map<string, StoredMediaRecord>();
const memoryMeta = new Map<string, string>();
const memorySubmissions = new Map<string, PendingSubmission>();
const memoryPrivatePhones = new Map<string, PrivatePhoneRecord>();
const objectUrlCache = new Map<string, string>();

let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ARCHIVES)) {
        db.createObjectStore(STORE_ARCHIVES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'assetId' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_SUBMISSIONS)) {
        db.createObjectStore(STORE_SUBMISSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PRIVATE_PHONES)) {
        db.createObjectStore(STORE_PRIVATE_PHONES, { keyPath: 'personId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  if (!hasIndexedDb()) return undefined;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, value: T, key?: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  if (!hasIndexedDb()) return [];
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function saveArchive(archive: FamilyArchive): Promise<void> {
  memoryArchives.set(archive.id, archive);
  memoryMeta.set(ACTIVE_ARCHIVE_KEY, archive.id);
  if (hasIndexedDb()) {
    await idbPut(STORE_ARCHIVES, archive);
    await idbPut(STORE_META, archive.id, ACTIVE_ARCHIVE_KEY);
  }
}

export async function loadActiveArchive(): Promise<FamilyArchive | undefined> {
  if (!hasIndexedDb()) {
    const activeId = memoryMeta.get(ACTIVE_ARCHIVE_KEY);
    return activeId ? memoryArchives.get(activeId) : undefined;
  }
  const activeId = await idbGet<string>(STORE_META, ACTIVE_ARCHIVE_KEY);
  if (activeId) {
    const rawArchive = await idbGet<Record<string, unknown>>(STORE_ARCHIVES, activeId);
    if (rawArchive) {
      const normalized = migrateArchiveSchema(rawArchive);
      memoryArchives.set(normalized.id, normalized);
      return normalized;
    }
  }
  const all = await idbGetAll<Record<string, unknown>>(STORE_ARCHIVES);
  if (all.length > 0) {
    const normalizedList = all.map((item) => migrateArchiveSchema(item));
    normalizedList.sort((a, b) => b.updatedAt - a.updatedAt);
    return normalizedList[0];
  }
  return undefined;
}

export async function listSavedArchives(): Promise<FamilyArchive[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryArchives.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  const all = await idbGetAll<Record<string, unknown>>(STORE_ARCHIVES);
  return all
    .map((item) => migrateArchiveSchema(item))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteSavedArchive(archiveId: string): Promise<void> {
  memoryArchives.delete(archiveId);
  if (hasIndexedDb()) {
    await idbDelete(STORE_ARCHIVES, archiveId);
  }
}

export async function saveSubmissionRecord(submission: PendingSubmission): Promise<void> {
  memorySubmissions.set(submission.id, submission);
  if (hasIndexedDb()) {
    await idbPut(STORE_SUBMISSIONS, submission);
  }
}

export async function listSubmissionsForArchive(
  archiveId: string,
): Promise<PendingSubmission[]> {
  if (!hasIndexedDb()) {
    return Array.from(memorySubmissions.values())
      .filter((s) => s.archiveId === archiveId)
      .sort((a, b) => b.submittedAt - a.submittedAt);
  }
  const all = await idbGetAll<PendingSubmission>(STORE_SUBMISSIONS);
  for (const s of all) memorySubmissions.set(s.id, s);
  return all
    .filter((s) => s.archiveId === archiveId)
    .sort((a, b) => b.submittedAt - a.submittedAt);
}

export async function deleteSubmissionRecord(submissionId: string): Promise<void> {
  memorySubmissions.delete(submissionId);
  if (hasIndexedDb()) {
    await idbDelete(STORE_SUBMISSIONS, submissionId);
  }
}

/**
 * Private Phone Vault — isolated from public archive graph & public exports.
 */
export async function savePrivatePhone(record: PrivatePhoneRecord): Promise<void> {
  memoryPrivatePhones.set(record.personId, record);
  if (hasIndexedDb()) {
    await idbPut(STORE_PRIVATE_PHONES, record);
  }
}

export async function getPrivatePhone(personId: string): Promise<PrivatePhoneRecord | undefined> {
  const cached = memoryPrivatePhones.get(personId);
  if (cached) return cached;
  const fromDb = await idbGet<PrivatePhoneRecord>(STORE_PRIVATE_PHONES, personId);
  if (fromDb) memoryPrivatePhones.set(personId, fromDb);
  return fromDb;
}

export async function deletePrivatePhone(personId: string): Promise<void> {
  memoryPrivatePhones.delete(personId);
  if (hasIndexedDb()) {
    await idbDelete(STORE_PRIVATE_PHONES, personId);
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode portrait image.'));
      },
      mimeType,
      quality,
    );
  });
}

export async function processAndStorePortrait(file: File): Promise<PhotoReference> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a valid image file (JPG, PNG, WebP, or AVIF).');
  }

  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(rawUrl);
    const naturalW = img.naturalWidth || 1024;
    const naturalH = img.naturalHeight || 1024;
    const MAX_DIM = 2048;

    let finalBlob: Blob = file;
    let finalWidth = naturalW;
    let finalHeight = naturalH;
    let finalMime = file.type || 'image/jpeg';

    if (Math.max(naturalW, naturalH) > MAX_DIM) {
      const scale = MAX_DIM / Math.max(naturalW, naturalH);
      finalWidth = Math.round(naturalW * scale);
      finalHeight = Math.round(naturalH * scale);

      const canvas = document.createElement('canvas');
      canvas.width = finalWidth;
      canvas.height = finalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, finalWidth, finalHeight);

      finalMime = file.type === 'image/png' ? 'image/png' : 'image/webp';
      finalBlob = await canvasToBlob(canvas, finalMime, 0.92);
      if (!finalBlob.type) {
        finalMime = 'image/jpeg';
        finalBlob = await canvasToBlob(canvas, finalMime, 0.92);
      }
    }

    const assetId = generateId('portrait');
    const record: StoredMediaRecord = {
      assetId,
      mimeType: finalMime,
      width: finalWidth,
      height: finalHeight,
      blob: finalBlob,
      createdAt: Date.now(),
    };

    memoryMedia.set(assetId, record);
    if (hasIndexedDb()) {
      await idbPut(STORE_MEDIA, record);
    }

    const objUrl = URL.createObjectURL(finalBlob);
    objectUrlCache.set(assetId, objUrl);

    return {
      assetId,
      mimeType: finalMime,
      width: finalWidth,
      height: finalHeight,
      framing: {
        focalX: 0.5,
        focalY: 0.36,
        zoom: 1.0,
      },
    };
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

export async function getMediaRecord(assetId: string): Promise<StoredMediaRecord | undefined> {
  const cached = memoryMedia.get(assetId);
  if (cached) return cached;
  const fromDb = await idbGet<StoredMediaRecord>(STORE_MEDIA, assetId);
  if (fromDb) {
    memoryMedia.set(assetId, fromDb);
  }
  return fromDb;
}

export async function getMediaObjectUrl(assetId: string): Promise<string | undefined> {
  const existing = objectUrlCache.get(assetId);
  if (existing) return existing;

  const record = await getMediaRecord(assetId);
  if (!record) return undefined;

  const url = URL.createObjectURL(record.blob);
  objectUrlCache.set(assetId, url);
  return url;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function exportArchiveBundle(archive: FamilyArchive): Promise<PortableArchiveBundle> {
  const embeddedMedia: Record<string, string> = {};
  for (const person of Object.values(archive.people)) {
    const assetId = person.photo?.assetId;
    if (!assetId || embeddedMedia[assetId]) continue;
    const record = await getMediaRecord(assetId);
    if (record) {
      embeddedMedia[assetId] = await blobToDataUrl(record.blob);
    }
  }

  return {
    format: 'atelier-lineage-bundle',
    version: 2,
    exportedAt: Date.now(),
    archive,
    embeddedMedia,
  };
}

export async function importArchiveBundle(rawJson: string): Promise<FamilyArchive> {
  const parsed: unknown = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid archive file format.');
  }

  const candidate = parsed as Partial<PortableArchiveBundle> & Record<string, unknown>;
  let rawArchiveObj: Record<string, unknown>;
  let embeddedMedia: Record<string, string> = {};

  if (candidate.format === 'atelier-lineage-bundle' && candidate.archive) {
    rawArchiveObj = candidate.archive as unknown as Record<string, unknown>;
    embeddedMedia = candidate.embeddedMedia ?? {};
  } else if (candidate.people && candidate.unions && candidate.title) {
    rawArchiveObj = candidate;
  } else {
    throw new Error('Unrecognized lineage archive structure.');
  }

  const hydrated = migrateArchiveSchema(rawArchiveObj);

  for (const [assetId, dataUrl] of Object.entries(embeddedMedia)) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) continue;
    const blob = await dataUrlToBlob(dataUrl);
    const matchingPerson = Object.values(hydrated.people).find(
      (p) => p.photo?.assetId === assetId,
    );
    const record: StoredMediaRecord = {
      assetId,
      mimeType: blob.type || matchingPerson?.photo?.mimeType || 'image/webp',
      width: matchingPerson?.photo?.width ?? 1024,
      height: matchingPerson?.photo?.height ?? 1024,
      blob,
      createdAt: Date.now(),
    };
    memoryMedia.set(assetId, record);
    if (hasIndexedDb()) {
      await idbPut(STORE_MEDIA, record);
    }
    const oldUrl = objectUrlCache.get(assetId);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    objectUrlCache.set(assetId, URL.createObjectURL(blob));
  }

  await saveArchive(hydrated);
  return hydrated;
}
