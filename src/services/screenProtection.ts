import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export type ShieldReason =
  | 'capture-shortcut'
  | 'printscreen'
  | 'visibility'
  | 'focus-lost'
  | 'print'
  | 'screen-record';

export interface ScreenProtectionState {
  redacted: boolean;
  reason: ShieldReason | null;
  attemptCount: number;
  viewerLabel: string;
  triggerRedaction: (reason: ShieldReason, holdMs?: number) => void;
  resumeView: () => void;
}

const DEFAULT_STATE: ScreenProtectionState = {
  redacted: false,
  reason: null,
  attemptCount: 0,
  viewerLabel: 'Protected Family Archive',
  triggerRedaction: () => {},
  resumeView: () => {},
};

export const ScreenProtectionContext = createContext<ScreenProtectionState>(DEFAULT_STATE);

export function useScreenProtection(): ScreenProtectionState {
  return useContext(ScreenProtectionContext);
}

/**
 * Identifies desktop OS & browser screenshot, screen-recording, print, or save-page shortcuts.
 */
export function isCaptureShortcutEvent(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'keyCode'>,
): 'printscreen' | 'capture-shortcut' | 'print' | 'save' | null {
  if (e.key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44) {
    return 'printscreen';
  }
  // Windows Snipping Tool / Game Bar capture shortcuts (Win+Shift+S / Win+Shift+R)
  if (e.metaKey && e.shiftKey && ['s', 'S', 'r', 'R'].includes(e.key)) {
    return 'capture-shortcut';
  }
  // macOS Screenshot & Screen Recording hotkeys (Cmd+Shift+3 / 4 / 5 / 6)
  if (e.metaKey && e.shiftKey && ['3', '4', '5', '6'].includes(e.key)) {
    return 'capture-shortcut';
  }
  // Print / Save PDF intercept
  if ((e.ctrlKey || e.metaKey) && ['p', 'P'].includes(e.key)) {
    return 'print';
  }
  // Save page / view source intercept outside editable inputs
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && ['s', 'S', 'u', 'U'].includes(e.key)) {
    return 'save';
  }
  return null;
}

export function useScreenProtectionController(
  viewerLabel: string,
  onCaptureAttempt?: (reason: ShieldReason) => void,
  enabled = true,
): ScreenProtectionState {
  const [redacted, setRedacted] = useState(false);
  const [reason, setReason] = useState<ShieldReason | null>(null);
  const [attemptCount, setAttemptCount] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdUntilRef = useRef(0);
  const onCaptureAttemptRef = useRef(onCaptureAttempt);

  useEffect(() => {
    onCaptureAttemptRef.current = onCaptureAttempt;
  }, [onCaptureAttempt]);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const triggerRedaction = useCallback((nextReason: ShieldReason, holdMs = 0) => {
    setRedacted(true);
    setReason(nextReason);
    if (nextReason !== 'visibility' && nextReason !== 'focus-lost') {
      setAttemptCount((c) => c + 1);
      onCaptureAttemptRef.current?.(nextReason);
    }
    if (holdMs > 0) {
      const nextUntil = Date.now() + holdMs;
      holdUntilRef.current = Math.max(holdUntilRef.current, nextUntil);
      clearHoldTimer();
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        if (document.visibilityState === 'visible') {
          setRedacted(false);
          setReason(null);
        }
      }, holdMs);
    }
  }, []);

  const resumeView = useCallback(() => {
    clearHoldTimer();
    holdUntilRef.current = 0;
    setRedacted(false);
    setReason(null);
  }, []);

  useEffect(() => {
    if (!enabled) {
      clearHoldTimer();
      holdUntilRef.current = 0;
      return;
    }

    const handleKey = (e: KeyboardEvent) => {
      const kind = isCaptureShortcutEvent(e);
      if (!kind) return;

      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (kind === 'save' && inEditable) return;

      if (kind === 'print' || kind === 'save' || kind === 'printscreen') {
        e.preventDefault();
        e.stopPropagation();
      }
      if (kind === 'printscreen') {
        try {
          void navigator.clipboard?.writeText(
            'Protected Archive Content — Screenshots Restricted by Heirloom Lineage DRM.',
          );
        } catch {
          // Clipboard permissions may decline outside user gesture
        }
      }

      triggerRedaction(kind === 'print' ? 'print' : kind === 'printscreen' ? 'printscreen' : 'capture-shortcut', 2600);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        triggerRedaction('visibility');
      } else if (Date.now() >= holdUntilRef.current) {
        setRedacted(false);
        setReason(null);
      }
    };

    const handleWindowBlur = () => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === 'file') {
        return;
      }
      // Engage redaction curtain while external OS snipping/recorder overlay holds focus
      triggerRedaction('focus-lost');
    };

    const handleWindowFocus = () => {
      if (Date.now() >= holdUntilRef.current) {
        setRedacted(false);
        setReason(null);
      }
    };

    const handleBeforePrint = () => {
      triggerRedaction('print', 4500);
    };

    const handleAfterPrint = () => {
      if (Date.now() >= holdUntilRef.current) {
        setRedacted(false);
        setReason(null);
      }
    };

    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('keyup', handleKey, true);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);

    // Monitor navigator.mediaDevices.getDisplayMedia for in-browser screen recording attempts
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const origGetDisplayMedia = md && typeof md.getDisplayMedia === 'function' ? md.getDisplayMedia.bind(md) : null;
    if (md && origGetDisplayMedia) {
      try {
        md.getDisplayMedia = async (constraints?: DisplayMediaStreamOptions) => {
          triggerRedaction('screen-record', 6000);
          const stream = await origGetDisplayMedia(constraints);
          stream.getTracks().forEach((track) => {
            track.addEventListener('ended', () => {
              if (Date.now() >= holdUntilRef.current) {
                setRedacted(false);
                setReason(null);
              }
            });
          });
          return stream;
        };
      } catch {
        // Ignore read-only mediaDevices properties in strict sandboxes
      }
    }

    return () => {
      clearHoldTimer();
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('keyup', handleKey, true);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      if (md && origGetDisplayMedia) {
        try {
          md.getDisplayMedia = origGetDisplayMedia;
        } catch {
          // Ignore cleanup restrictions
        }
      }
    };
  }, [enabled, triggerRedaction]);

  return {
    redacted: enabled && redacted,
    reason: enabled ? reason : null,
    attemptCount,
    viewerLabel,
    triggerRedaction,
    resumeView,
  };
}

export const ScreenProtectionProvider: React.FC<{
  value: ScreenProtectionState;
  children: React.ReactNode;
}> = ({ value, children }) =>
  React.createElement(ScreenProtectionContext.Provider, { value }, children);
