/**
 * Fault-tolerant Entry & Ambient Sound Service.
 *
 * Supports two zero-config ways to attach an entry sound:
 * 1. Drop an audio file into `public/assets/audio/` named `entry-sound.mp3` (or `.wav` / `.ogg` / `.m4a`).
 * 2. Upload an audio file directly inside Admin Settings -> Archive Controls.
 *
 * If no sound file exists, or if browser autoplay/audio hardware rejects playback,
 * every operation fails silently so the application always runs smoothly without errors.
 */

const SOUND_DATA_STORAGE_KEY = 'atelier_entry_sound_data_v1';
const SOUND_NAME_STORAGE_KEY = 'atelier_entry_sound_name_v1';
const SOUND_MUTED_STORAGE_KEY = 'atelier_entry_sound_muted_v1';

export const ENTRY_SOUND_CANDIDATES = [
  '/assets/audio/entry-sound.mp3',
  '/assets/audio/entry-sound.wav',
  '/assets/audio/entry-sound.ogg',
  '/assets/audio/entry-sound.m4a',
  '/assets/audio/ambience.mp3',
];

export interface EntrySoundState {
  muted: boolean;
  hasSound: boolean;
  sourceLabel: string | null;
  playing: boolean;
}

let activeAudio: HTMLAudioElement | null = null;
let cachedResolvedUrl: string | null | undefined = undefined;
let cachedSourceLabel: string | null = null;
let unlockListenerAttached = false;
let initialized = false;
let isPlayingState = false;
const listeners = new Set<(state: EntrySoundState) => void>();

function safeLocalStorageGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
  return false;
}

function safeLocalStorageRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

export function isEntrySoundMuted(): boolean {
  return safeLocalStorageGet(SOUND_MUTED_STORAGE_KEY) === 'true';
}

export function getEntrySoundState(): EntrySoundState {
  const customData = safeLocalStorageGet(SOUND_DATA_STORAGE_KEY);
  const customName = safeLocalStorageGet(SOUND_NAME_STORAGE_KEY);
  const hasStatic = typeof cachedResolvedUrl === 'string' && cachedResolvedUrl.length > 0;
  return {
    muted: isEntrySoundMuted(),
    hasSound: Boolean(customData || hasStatic),
    sourceLabel: customData ? customName || 'Custom Sound' : hasStatic ? cachedSourceLabel : null,
    playing: isPlayingState,
  };
}

function notifyListeners(): void {
  const snap = getEntrySoundState();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {
      // Never propagate subscriber errors
    }
  });
}

export function subscribeEntrySound(cb: (state: EntrySoundState) => void): () => void {
  listeners.add(cb);
  cb(getEntrySoundState());
  return () => {
    listeners.delete(cb);
  };
}

async function resolveStaticAudioUrl(): Promise<string | null> {
  if (cachedResolvedUrl !== undefined) {
    return cachedResolvedUrl;
  }
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    cachedResolvedUrl = null;
    return null;
  }

  for (const candidate of ENTRY_SOUND_CANDIDATES) {
    try {
      const res = await fetch(candidate, { method: 'HEAD' });
      const contentType = res.headers.get('content-type') ?? '';
      // Guard against Vite SPA fallback returning 200 text/html for missing asset paths
      if (res.ok && contentType.toLowerCase().startsWith('audio/')) {
        cachedResolvedUrl = candidate;
        cachedSourceLabel = candidate.split('/').pop() ?? candidate;
        notifyListeners();
        return candidate;
      }
    } catch {
      // Ignore network/sandbox/abort errors cleanly
    }
  }

  cachedResolvedUrl = null;
  cachedSourceLabel = null;
  return null;
}

function cleanupAudio(): void {
  if (!activeAudio) return;
  try {
    activeAudio.pause();
    activeAudio.src = '';
  } catch {
    // Ignore
  }
  activeAudio = null;
  isPlayingState = false;
}

function attachAutoplayUnlock(url: string): void {
  if (unlockListenerAttached || typeof window === 'undefined') return;
  unlockListenerAttached = true;

  const unlock = () => {
    unlockListenerAttached = false;
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    if (!isEntrySoundMuted()) {
      void startAudioPlayback(url, false);
    }
  };

  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

async function startAudioPlayback(url: string, allowAutoplayRetry = true): Promise<void> {
  if (typeof Audio === 'undefined' || !url || isEntrySoundMuted()) return;

  try {
    if (!activeAudio || activeAudio.src !== url) {
      cleanupAudio();
      const audio = new Audio(url);
      audio.volume = 0.42;
      audio.loop = false;
      audio.preload = 'auto';
      audio.addEventListener('ended', () => {
        isPlayingState = false;
        notifyListeners();
      });
      audio.addEventListener('error', () => {
        // Silently absorb decode / missing-file errors without bubbling unhandled rejections
        isPlayingState = false;
        cleanupAudio();
        notifyListeners();
      });
      activeAudio = audio;
    }

    await activeAudio.play();
    isPlayingState = true;
    notifyListeners();
  } catch (err) {
    isPlayingState = false;
    // Browsers reject initial autoplay until first user gesture (NotAllowedError)
    const errName = err instanceof Error ? err.name : '';
    if (allowAutoplayRetry && errName === 'NotAllowedError') {
      attachAutoplayUnlock(url);
    } else {
      cleanupAudio();
    }
    notifyListeners();
  }
}

export async function resolveAvailableSoundUrl(): Promise<string | null> {
  const customData = safeLocalStorageGet(SOUND_DATA_STORAGE_KEY);
  if (customData && customData.startsWith('data:audio/')) {
    return customData;
  }
  return resolveStaticAudioUrl();
}

export async function initAndPlayEntrySound(): Promise<void> {
  if (initialized) return;
  initialized = true;

  try {
    const url = await resolveAvailableSoundUrl();
    notifyListeners();
    if (!url || isEntrySoundMuted()) return;
    await startAudioPlayback(url, true);
  } catch {
    // App always remains resilient even when sound initialization fails
  }
}

export async function toggleEntrySoundMute(): Promise<boolean> {
  const nextMuted = !isEntrySoundMuted();
  safeLocalStorageSet(SOUND_MUTED_STORAGE_KEY, String(nextMuted));

  if (nextMuted) {
    if (activeAudio) {
      try {
        activeAudio.pause();
      } catch {
        // Ignore
      }
    }
    isPlayingState = false;
    notifyListeners();
    return nextMuted;
  }

  const url = await resolveAvailableSoundUrl();
  if (url) {
    await startAudioPlayback(url, false);
  } else {
    notifyListeners();
  }
  return nextMuted;
}

export async function setCustomEntrySoundFile(
  file: File,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!file || (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name))) {
      return { ok: false, error: 'Unsupported audio file format.' };
    }
    if (file.size > 4.5 * 1024 * 1024) {
      return { ok: false, error: 'Audio file must be under 4.5 MB for browser storage.' };
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed to read audio file'));
      };
      reader.onerror = () => reject(new Error('Failed to read audio file'));
      reader.readAsDataURL(file);
    });

    if (!safeLocalStorageSet(SOUND_DATA_STORAGE_KEY, dataUrl)) {
      return { ok: false, error: 'Browser storage limit reached for this audio file.' };
    }
    safeLocalStorageSet(SOUND_NAME_STORAGE_KEY, file.name);
    safeLocalStorageSet(SOUND_MUTED_STORAGE_KEY, 'false');

    cleanupAudio();
    notifyListeners();
    await startAudioPlayback(dataUrl, false);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to load audio file.' };
  }
}

export function clearCustomEntrySound(): void {
  safeLocalStorageRemove(SOUND_DATA_STORAGE_KEY);
  safeLocalStorageRemove(SOUND_NAME_STORAGE_KEY);
  cleanupAudio();
  notifyListeners();
}
