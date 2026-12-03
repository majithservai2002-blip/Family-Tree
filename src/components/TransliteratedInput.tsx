import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getCuratedTamilTransliterations,
  getLocalTamilTransliterations,
  getTamilTransliterationSuggestions,
  whitelistUnicodeTamil,
} from '../services/transliterationService';
import {
  getLiveSemanticTamilSuggestions,
  getSemanticTamilOptions,
  isSemanticContext,
  type TranslatableField,
  type TranslationFieldContext,
} from '../services/translationService';

interface TransliteratedInputProps {
  value: string;
  onChange: (nextValue: string, meta?: { fromLatinCommit?: boolean }) => void;
  translitMode: 'inline-replace' | 'companion-suggest';
  fieldContext?: TranslatableField;
  onAcceptCompanion?: (tamilText: string) => void;
  onLatinBufferChange?: (buffer: string, prevBuffer: string) => void;
  onCommitWithLatin?: (tamilText: string, latinText: string) => void;
  companionLocked?: boolean;
  companionValue?: string;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  dataTestId?: string;
  invalid?: boolean;
  autoFocus?: boolean;
  inputElRef?: React.MutableRefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  onBlur?: () => void;
}

function extractActiveToken(value: string, caret: number): {
  token: string;
  tokenStart: number;
  precedingWords: string[];
} {
  const before = value.slice(0, caret);
  const match = before.match(/([a-zA-Z]{2,})$/);
  if (!match) {
    return { token: '', tokenStart: caret, precedingWords: [] };
  }
  const token = match[1];
  const tokenStart = caret - token.length;
  const prefixText = before.slice(0, tokenStart).trim();
  const precedingWords = prefixText ? prefixText.split(/\s+/) : [];
  return { token, tokenStart, precedingWords };
}

export const TransliteratedInput: React.FC<TransliteratedInputProps> = ({
  value,
  onChange,
  translitMode,
  fieldContext = 'name',
  onAcceptCompanion,
  onLatinBufferChange,
  onCommitWithLatin,
  companionLocked = false,
  multiline = false,
  rows = 3,
  placeholder,
  dataTestId,
  invalid = false,
  autoFocus,
  inputElRef,
  onBlur,
}) => {
  const isTamilPrimary = translitMode === 'inline-replace';
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const scriptNoticeTimerRef = useRef<number | null>(null);

  const [focused, setFocused] = useState(false);
  const [editedWhileFocused, setEditedWhileFocused] = useState(false);
  const [caretPos, setCaretPos] = useState(value.length);
  const [dismissedForQuery, setDismissedForQuery] = useState<string | null>(null);
  const [latinBuffer, setLatinBuffer] = useState('');
  const [scriptBlockedNotice, setScriptBlockedNotice] = useState(false);

  const [remoteSuggestions, setRemoteSuggestions] = useState<{
    token: string;
    items: string[];
  }>({ token: '', items: [] });
  const [semanticRemoteSuggestions, setSemanticRemoteSuggestions] = useState<{
    query: string;
    items: string[];
  }>({ query: '', items: [] });
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    return () => {
      if (scriptNoticeTimerRef.current !== null) {
        window.clearTimeout(scriptNoticeTimerRef.current);
      }
    };
  }, []);

  const flashScriptBlockedNotice = () => {
    setScriptBlockedNotice(true);
    if (scriptNoticeTimerRef.current !== null) {
      window.clearTimeout(scriptNoticeTimerRef.current);
    }
    scriptNoticeTimerRef.current = window.setTimeout(() => {
      setScriptBlockedNotice(false);
    }, 2800);
  };

  const txContext: TranslationFieldContext =
    fieldContext === 'occupation'
      ? 'occupation'
      : fieldContext === 'epitaph'
        ? 'epitaph'
        : fieldContext === 'birthPlace' || fieldContext === 'restingPlace'
          ? 'location'
          : fieldContext === 'name'
            ? 'name'
            : 'biography';
  const isSemanticCompanion =
    translitMode === 'companion-suggest' && isSemanticContext(txContext);

  const sanitizedPermanentValue = useMemo(
    () => (isTamilPrimary ? whitelistUnicodeTamil(value).value : value),
    [isTamilPrimary, value],
  );

  const effectiveCaret = Math.min(caretPos, sanitizedPermanentValue.length);
  const { token: companionToken, precedingWords } = useMemo(
    () =>
      isTamilPrimary
        ? { token: latinBuffer, precedingWords: [] }
        : extractActiveToken(value, effectiveCaret),
    [isTamilPrimary, latinBuffer, value, effectiveCaret],
  );

  const activeToken = isTamilPrimary ? latinBuffer : companionToken;

  const localTokenCandidates = useMemo(
    () =>
      !isSemanticCompanion && activeToken
        ? getLocalTamilTransliterations(activeToken, fieldContext)
        : [],
    [isSemanticCompanion, activeToken, fieldContext],
  );

  const semanticSyncCandidates = useMemo(
    () => (isSemanticCompanion && value.trim() ? getSemanticTamilOptions(value, txContext) : []),
    [isSemanticCompanion, value, txContext],
  );

  useEffect(() => {
    let active = true;
    if (isSemanticCompanion) {
      const cleanQuery = value.trim();
      if (!focused || !cleanQuery || /[\u0B80-\u0BFF]/.test(cleanQuery)) return;
      const timer = setTimeout(() => {
        void getLiveSemanticTamilSuggestions(cleanQuery, txContext).then((items) => {
          if (active && items.length > 0) {
            setSemanticRemoteSuggestions({ query: cleanQuery.toLowerCase(), items });
          }
        });
      }, 120);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }

    if (!focused || !activeToken) return;
    void getTamilTransliterationSuggestions(activeToken, fieldContext).then((items) => {
      if (active && items.length > 0) {
        setRemoteSuggestions({ token: activeToken.toLowerCase(), items });
      }
    });
    return () => {
      active = false;
    };
  }, [focused, isSemanticCompanion, value, txContext, activeToken, fieldContext]);

  const tokenCandidates = useMemo(() => {
    if (isSemanticCompanion) return [];
    if (!activeToken) return [];
    const merged: string[] = [];
    const seen = new Set<string>();
    const push = (item: string) => {
      if (item && !seen.has(item)) {
        seen.add(item);
        merged.push(item);
      }
    };
    if (isSemanticContext(txContext)) {
      const semanticMatches = getSemanticTamilOptions(activeToken, txContext);
      semanticMatches.forEach(push);
    }
    const curated = getCuratedTamilTransliterations(activeToken);
    if (curated) curated.forEach(push);
    if (remoteSuggestions.token === activeToken.toLowerCase()) {
      remoteSuggestions.items.forEach(push);
    }
    localTokenCandidates.forEach(push);
    return merged.slice(0, 6);
  }, [isSemanticCompanion, activeToken, txContext, localTokenCandidates, remoteSuggestions]);

  const companionPrefix = useMemo(() => {
    if (isSemanticCompanion || translitMode !== 'companion-suggest' || precedingWords.length === 0) {
      return '';
    }
    return precedingWords
      .map((w) => {
        if (/[\u0B80-\u0BFF]/.test(w)) return w;
        const clean = w.replace(/[^a-zA-Z]/g, '');
        if (!clean) return '';
        return getLocalTamilTransliterations(clean, fieldContext)[0] ?? w;
      })
      .filter(Boolean)
      .join(' ');
  }, [isSemanticCompanion, translitMode, precedingWords, fieldContext]);

  const suggestions = useMemo(() => {
    if (isSemanticCompanion) {
      const merged: string[] = [];
      const seen = new Set<string>();
      const push = (item: string) => {
        const clean = item.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          merged.push(clean);
        }
      };
      semanticSyncCandidates.forEach(push);
      if (semanticRemoteSuggestions.query === value.trim().toLowerCase()) {
        semanticRemoteSuggestions.items.forEach(push);
      }
      return merged.slice(0, 6);
    }
    if (translitMode !== 'companion-suggest' || !companionPrefix) {
      return tokenCandidates;
    }
    return tokenCandidates.map((cand) => `${companionPrefix} ${cand}`.trim());
  }, [
    isSemanticCompanion,
    semanticSyncCandidates,
    semanticRemoteSuggestions,
    value,
    translitMode,
    companionPrefix,
    tokenCandidates,
  ]);

  const activeQueryKey = isTamilPrimary ? latinBuffer : value;
  const hasTriggerToken = isSemanticCompanion
    ? Boolean(value.trim())
    : isTamilPrimary
      ? latinBuffer.length >= 1
      : activeToken.length >= 2;

  const isOpen =
    focused &&
    editedWhileFocused &&
    suggestions.length > 0 &&
    dismissedForQuery !== activeQueryKey &&
    hasTriggerToken;

  useEffect(() => {
    if (!isOpen) return;
    requestAnimationFrame(() => {
      dropdownRef.current?.scrollIntoView({ block: 'nearest' });
    });
  }, [isOpen, suggestions.length]);

  const boundedIndex = activeIndex < suggestions.length ? activeIndex : 0;

  const commitTamilBuffer = (
    chosenTamil: string,
    appendTrailingSpace: boolean,
    refocusInput = true,
  ) => {
    const cleanTamil = whitelistUnicodeTamil(chosenTamil).value;
    const committedLatin = latinBuffer;
    if (!cleanTamil) {
      setLatinBuffer('');
      onLatinBufferChange?.('', committedLatin);
      return;
    }
    const base = sanitizedPermanentValue;
    const pos = Math.min(effectiveCaret, base.length);
    const suffix = appendTrailingSpace ? ' ' : '';
    const inserted = `${cleanTamil}${suffix}`;
    const nextVal = whitelistUnicodeTamil(`${base.slice(0, pos)}${inserted}${base.slice(pos)}`).value;
    const nextCaret = pos + inserted.length;

    setLatinBuffer('');
    setDismissedForQuery(null);
    setActiveIndex(0);
    setCaretPos(nextCaret);
    onChange(nextVal, { fromLatinCommit: true });
    onCommitWithLatin?.(cleanTamil, committedLatin);

    if (refocusInput) {
      requestAnimationFrame(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.setSelectionRange(nextCaret, nextCaret);
        }
      });
    }
  };

  const applySuggestion = (chosenIndex: number, viaTab = false, appendSpace = false) => {
    const selected = suggestions[chosenIndex] ?? suggestions[0];
    if (!selected) return;

    if (isTamilPrimary) {
      commitTamilBuffer(selected, appendSpace, !viaTab);
      return;
    }

    if (viaTab && companionLocked) {
      setDismissedForQuery(value);
      return;
    }
    onAcceptCompanion?.(selected);
    setDismissedForQuery(value);
    setActiveIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (isTamilPrimary) {
      // Capture ASCII typing directly into ephemeral phonetic composition buffer -> zero Latin leakage!
      if (
        /^[a-zA-Z]$/.test(e.key) &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        const el = e.currentTarget;
        const start = el.selectionStart ?? sanitizedPermanentValue.length;
        const end = el.selectionEnd ?? start;
        if (end > start) {
          const deleted = `${sanitizedPermanentValue.slice(0, start)}${sanitizedPermanentValue.slice(end)}`;
          onChange(deleted);
          setCaretPos(start);
        } else {
          setCaretPos(start);
        }
        const prevBuf = latinBuffer;
        const nextBuf = prevBuf + e.key;
        setLatinBuffer(nextBuf);
        onLatinBufferChange?.(nextBuf, prevBuf);
        setEditedWhileFocused(true);
        setDismissedForQuery(null);
        setActiveIndex(0);
        setScriptBlockedNotice(false);
        return;
      }

      // Instantaneous Spacebar Commitment: converts buffered phonetic text straight to permanent Tamil
      if ((e.key === ' ' || e.code === 'Space') && latinBuffer.length > 0) {
        e.preventDefault();
        const selected =
          suggestions[boundedIndex] ??
          suggestions[0] ??
          getLocalTamilTransliterations(latinBuffer, fieldContext)[0] ??
          '';
        commitTamilBuffer(selected, true);
        return;
      }

      if (e.key === 'Backspace' && latinBuffer.length > 0) {
        e.preventDefault();
        const prevBuf = latinBuffer;
        const nextBuf = prevBuf.slice(0, -1);
        setLatinBuffer(nextBuf);
        onLatinBufferChange?.(nextBuf, prevBuf);
        setActiveIndex(0);
        return;
      }

      if (e.key === 'Escape' && latinBuffer.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        const prev = latinBuffer;
        setLatinBuffer('');
        onLatinBufferChange?.('', prev);
        return;
      }
    }

    if (!isOpen) {
      if (e.key === 'ArrowDown' && suggestions.length > 0 && hasTriggerToken) {
        e.preventDefault();
        setEditedWhileFocused(true);
        setDismissedForQuery(null);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter' && !multiline) {
      e.preventDefault();
      applySuggestion(boundedIndex, false, false);
    } else if (e.key === 'Tab') {
      applySuggestion(boundedIndex, true, false);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setDismissedForQuery(activeQueryKey);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!isTamilPrimary) return;
    const rawPaste = e.clipboardData.getData('text');
    const check = whitelistUnicodeTamil(rawPaste);
    if (!check.hadDisallowedLatin) return;

    // Enforce Unicode Tamil Script Whitelist cleanly on paste: block disallowed Latin script
    e.preventDefault();
    flashScriptBlockedNotice();
    if (check.value.trim()) {
      const el = e.currentTarget;
      const start = el.selectionStart ?? sanitizedPermanentValue.length;
      const end = el.selectionEnd ?? start;
      const merged = whitelistUnicodeTamil(
        `${sanitizedPermanentValue.slice(0, start)}${check.value}${sanitizedPermanentValue.slice(end)}`,
      ).value;
      const nextCaret = start + check.value.length;
      setCaretPos(nextCaret);
      onChange(merged);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const rawVal = e.target.value;

    if (isTamilPrimary) {
      const check = whitelistUnicodeTamil(rawVal);
      if (check.hadDisallowedLatin) {
        const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
        const asciiMatch = rawVal.match(/([a-zA-Z]+)(\s?)$/);
        const isInteractiveTyping =
          focused && (inputType === 'insertText' || inputType === 'insertCompositionText');

        // Support mobile virtual keyboards / CDP Input.insertText typing into phonetic buffer or Space commit
        if (isInteractiveTyping && asciiMatch) {
          const asciiWord = asciiMatch[1];
          const trailingSpace = asciiMatch[2];
          if (trailingSpace === ' ') {
            const combinedBuf = `${latinBuffer}${asciiWord}`;
            const topTamil =
              getLocalTamilTransliterations(combinedBuf, fieldContext)[0] ?? '';
            const cleanPrefix = check.value.replace(/\s+$/, '');
            const spaceJoin = cleanPrefix ? `${cleanPrefix} ` : '';
            const committed = whitelistUnicodeTamil(`${spaceJoin}${topTamil} `).value;
            setLatinBuffer('');
            setEditedWhileFocused(true);
            setDismissedForQuery(null);
            setCaretPos(committed.length);
            onChange(committed, { fromLatinCommit: true });
            if (topTamil) onCommitWithLatin?.(topTamil, combinedBuf);
            return;
          }
          const prevBuf = latinBuffer;
          const nextBuf = `${prevBuf}${asciiWord}`;
          setLatinBuffer(nextBuf);
          onLatinBufferChange?.(nextBuf, prevBuf);
          setEditedWhileFocused(true);
          setDismissedForQuery(null);
          setActiveIndex(0);
          onChange(check.value);
          return;
        }

        // Strict block of raw non-buffered Latin characters
        flashScriptBlockedNotice();
        setCaretPos(check.value.length);
        onChange(check.value);
        return;
      }

      setEditedWhileFocused(true);
      setDismissedForQuery(null);
      setActiveIndex(0);
      const sel = e.target.selectionStart;
      setCaretPos(sel !== null && sel >= 0 ? Math.min(sel, check.value.length) : check.value.length);
      onChange(check.value);
      return;
    }

    setEditedWhileFocused(true);
    setDismissedForQuery(null);
    setActiveIndex(0);
    const sel = e.target.selectionStart;
    setCaretPos(sel && sel > 0 ? sel : rawVal.length);
    onChange(rawVal);
  };

  const handleCursorSync = (e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    setCaretPos(target.selectionStart ?? target.value.length);
  };

  const handleFieldBlur = () => {
    if (isTamilPrimary && latinBuffer.length > 0) {
      const fallback =
        suggestions[boundedIndex] ??
        suggestions[0] ??
        getLocalTamilTransliterations(latinBuffer, fieldContext)[0];
      const committedLatin = latinBuffer;
      if (fallback) {
        const cleanTamil = whitelistUnicodeTamil(fallback).value;
        const base = sanitizedPermanentValue;
        const pos = Math.min(effectiveCaret, base.length);
        onChange(
          whitelistUnicodeTamil(`${base.slice(0, pos)}${cleanTamil}${base.slice(pos)}`).value,
          { fromLatinCommit: true },
        );
        onCommitWithLatin?.(cleanTamil, committedLatin);
      }
      setLatinBuffer('');
    }
    setFocused(false);
    setEditedWhileFocused(false);
    onBlur?.();
  };

  const displayedValue = isTamilPrimary ? sanitizedPermanentValue : value;

  return (
    <div className="translit-field-wrap">
      {multiline ? (
        <textarea
          ref={(el) => {
            inputRef.current = el;
            if (inputElRef) inputElRef.current = el;
          }}
          rows={rows}
          data-testid={dataTestId}
          lang={isTamilPrimary ? 'ta' : 'en'}
          className={invalid ? 'input--invalid' : undefined}
          value={displayedValue}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={handleChange}
          onPaste={handlePaste}
          onFocus={(e) => {
            setFocused(true);
            setCaretPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
          }}
          onBlur={handleFieldBlur}
          onClick={handleCursorSync}
          onKeyUp={handleCursorSync}
          onKeyDown={handleKeyDown}
        />
      ) : (
        <input
          ref={(el) => {
            inputRef.current = el;
            if (inputElRef) inputElRef.current = el;
          }}
          type="text"
          data-testid={dataTestId}
          lang={isTamilPrimary ? 'ta' : 'en'}
          className={invalid ? 'input--invalid' : undefined}
          value={displayedValue}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={handleChange}
          onPaste={handlePaste}
          onFocus={(e) => {
            setFocused(true);
            setCaretPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
          }}
          onBlur={handleFieldBlur}
          onClick={handleCursorSync}
          onKeyUp={handleCursorSync}
          onKeyDown={handleKeyDown}
        />
      )}

      {isTamilPrimary && latinBuffer.length > 0 && (
        <div
          className="tamil-composition-bar"
          data-testid={dataTestId ? `${dataTestId}-composition-buffer` : undefined}
        >
          <span className="tamil-composition-bar__latin">{latinBuffer}</span>
          <span className="tamil-composition-bar__arrow">→</span>
          <strong className="tamil-composition-bar__preview">
            {suggestions[boundedIndex] ?? suggestions[0] ?? '…'}
          </strong>
          <button
            type="button"
            className="tamil-composition-bar__space"
            onPointerDown={(e) => {
              e.preventDefault();
              applySuggestion(boundedIndex, false, true);
            }}
          >
            Space ⎵
          </button>
        </div>
      )}

      {isTamilPrimary && scriptBlockedNotice && (
        <div
          className="script-lock-warning"
          data-testid={dataTestId ? `${dataTestId}-script-blocked` : undefined}
          role="status"
        >
          தமிழ் Unicode script strictly enforced — Latin letters blocked.
        </div>
      )}

      {isOpen && (
        <div
          ref={dropdownRef}
          className="translit-dropdown"
          role="listbox"
          aria-label="Tamil transliteration suggestions"
          data-testid={dataTestId ? `${dataTestId}-translit-dropdown` : undefined}
        >
          <div className="translit-dropdown__header">
            <span>
              {isTamilPrimary
                ? 'தமிழ் · Space ⎵ to commit'
                : isSemanticCompanion
                  ? 'தமிழ் · Meaning suggestions'
                  : 'தமிழ் companion suggestions'}
            </span>
            <span className="translit-dropdown__hint">
              {isTamilPrimary ? 'Space ⎵ / Tab ↹' : 'Tab ↹'}
            </span>
          </div>
          <div className="translit-dropdown__list">
            {suggestions.map((item, idx) => (
              <button
                key={`${item}-${idx}`}
                type="button"
                tabIndex={-1}
                role="option"
                aria-selected={idx === boundedIndex}
                data-testid={
                  dataTestId ? `${dataTestId}-translit-option-${idx}` : undefined
                }
                className={`translit-option ${idx === boundedIndex ? 'is-active' : ''}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (isTamilPrimary) {
                    commitTamilBuffer(item, false);
                  } else {
                    applySuggestion(idx, false, false);
                  }
                }}
              >
                <span className="translit-option__num">{idx + 1}.</span>
                <span className="translit-option__tamil">{item}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
