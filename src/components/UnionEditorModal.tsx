import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { validateCrossLingualPair } from '../engine/linguisticValidation';
import { formatFullName } from '../engine/lineageGraph';
import { getTranslations } from '../i18n/translations';
import {
  detectLanguage,
  resolveCommittedEnglishWord,
  translateEnglishToTamil,
  translateTamilToEnglish,
  translateTextBilingual,
} from '../services/translationService';
import type { FamilyArchive, LanguageCode, Union, UnionDraft, UnionKind } from '../types/lineage';
import { TransliteratedInput } from './TransliteratedInput';

interface UnionEditorModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  union: Union;
  canDelete?: boolean;
  onDelete?: (unionId: string) => void;
  onClose: () => void;
  onSave: (unionId: string, draft: UnionDraft) => void;
}

function initialUnionField(
  union: Union,
  field: 'location' | 'notes',
  targetLang: LanguageCode,
): string {
  const explicit = union.translations?.[field]?.[targetLang];
  if (explicit) return explicit;
  const raw = union[field]?.trim();
  if (raw && detectLanguage(raw) === targetLang) return raw;
  return '';
}

export const UnionEditorModal: React.FC<UnionEditorModalProps> = ({
  lang,
  archive,
  union,
  canDelete = false,
  onDelete,
  onClose,
  onSave,
}) => {
  const t = getTranslations(lang);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [kind, setKind] = useState<UnionKind>(union.kind);
  const [startYear, setStartYear] = useState(
    union.startYear !== undefined ? String(union.startYear) : '',
  );
  const [endYear, setEndYear] = useState(
    union.endYear !== undefined ? String(union.endYear) : '',
  );
  const [locationEn, setLocationEn] = useState(() => initialUnionField(union, 'location', 'en'));
  const [locationTa, setLocationTa] = useState(() => initialUnionField(union, 'location', 'ta'));
  const [notesEn, setNotesEn] = useState(() => initialUnionField(union, 'notes', 'en'));
  const [notesTa, setNotesTa] = useState(() => initialUnionField(union, 'notes', 'ta'));
  const [manualLocTa, setManualLocTa] = useState(false);
  const [manualNotesTa, setManualNotesTa] = useState(false);
  const [semanticRevision, setSemanticRevision] = useState(0);
  const attemptedNotesRef = useRef<Set<string>>(new Set());
  const committedEnPrefixRef = useRef<Record<'location' | 'notes', string>>({
    location: initialUnionField(union, 'location', 'en').trim(),
    notes: initialUnionField(union, 'notes', 'en').trim(),
  });

  const locationValidation = useMemo(
    () => validateCrossLingualPair(locationEn, locationTa, 'location', lang),
    [locationEn, locationTa, lang],
  );
  const notesValidation = useMemo(() => {
    void semanticRevision;
    return validateCrossLingualPair(notesEn, notesTa, 'notes', lang);
  }, [notesEn, notesTa, lang, semanticRevision]);

  const handleLocationBufferTyping = (buffer: string, prevBuffer = '') => {
    if (prevBuffer === '' && buffer.length > 0) {
      committedEnPrefixRef.current.location = locationTa.trim() ? locationEn.trim() : '';
    }
    const baseEn = committedEnPrefixRef.current.location ?? '';
    if (!buffer) {
      setLocationEn(baseEn);
      return;
    }
    const combinedEn = baseEn ? `${baseEn} ${buffer}`.trim() : buffer;
    setLocationEn(combinedEn);
  };

  const handleLocationCommit = (taWord: string, latinWord: string) => {
    const enResolved = resolveCommittedEnglishWord(taWord, latinWord, 'location');
    const baseEn = committedEnPrefixRef.current.location ?? '';
    const nextEn = baseEn ? `${baseEn} ${enResolved}`.trim() : enResolved;
    committedEnPrefixRef.current.location = nextEn;
    setLocationEn(nextEn);
  };

  const handleLocationTamilUpdate = (
    val: string,
    meta?: { fromLatinCommit?: boolean },
  ) => {
    setManualLocTa(Boolean(val.trim()));
    setLocationTa(val);
    if (meta?.fromLatinCommit) return;
    if (val.trim()) {
      const reflected = translateTamilToEnglish(val, 'location');
      if (reflected) {
        committedEnPrefixRef.current.location = reflected;
        setLocationEn(reflected);
      }
    } else {
      committedEnPrefixRef.current.location = '';
    }
  };

  const handleLocationEnglishUpdate = (val: string) => {
    committedEnPrefixRef.current.location = val.trim();
    setLocationEn(val);
    if (val.trim()) {
      const translated = translateEnglishToTamil(val, 'location');
      if (translated && !manualLocTa) {
        setLocationTa(translated);
      }
    }
  };

  const handleNotesBufferTyping = (buffer: string, prevBuffer = '') => {
    if (prevBuffer === '' && buffer.length > 0) {
      committedEnPrefixRef.current.notes = notesTa.trim() ? notesEn.trim() : '';
    }
    const baseEn = committedEnPrefixRef.current.notes ?? '';
    if (!buffer) {
      setNotesEn(baseEn);
      return;
    }
    const combinedEn = baseEn ? `${baseEn} ${buffer}`.trim() : buffer;
    setNotesEn(combinedEn);
  };

  const handleNotesCommit = (taWord: string, latinWord: string) => {
    const enResolved = resolveCommittedEnglishWord(taWord, latinWord, 'biography');
    const baseEn = committedEnPrefixRef.current.notes ?? '';
    const nextEn = baseEn ? `${baseEn} ${enResolved}`.trim() : enResolved;
    committedEnPrefixRef.current.notes = nextEn;
    setNotesEn(nextEn);
  };

  const handleNotesTamilUpdate = (
    val: string,
    meta?: { fromLatinCommit?: boolean },
  ) => {
    setManualNotesTa(Boolean(val.trim()));
    setNotesTa(val);
    if (meta?.fromLatinCommit) return;
    if (val.trim()) {
      const reflected = translateTamilToEnglish(val, 'biography');
      if (reflected) {
        committedEnPrefixRef.current.notes = reflected;
        setNotesEn(reflected);
      }
    } else {
      committedEnPrefixRef.current.notes = '';
    }
  };

  const handleNotesEnglishUpdate = (val: string) => {
    committedEnPrefixRef.current.notes = val.trim();
    setNotesEn(val);
    if (val.trim()) {
      const translated = translateEnglishToTamil(val, 'biography');
      if (translated && !manualNotesTa) {
        setNotesTa(translated);
      }
    }
  };

  useEffect(() => {
    const cleanEn = notesEn.trim();
    const cleanTa = notesTa.trim();
    if (!cleanEn || !cleanTa) return;
    const cacheId = `${cleanEn}::${cleanTa}`;
    if (attemptedNotesRef.current.has(cacheId)) return;
    if (!notesValidation.needsLiveVerification && (notesValidation.valid || notesValidation.suggestedTamil)) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      attemptedNotesRef.current.add(cacheId);
      void Promise.all([
        translateTextBilingual(cleanEn, 'ta', 'biography'),
        translateTextBilingual(cleanTa, 'en', 'biography'),
      ]).then(() => {
        if (active) setSemanticRevision((r) => r + 1);
      });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [notesEn, notesTa, notesValidation]);
  const hasLinguisticError = !locationValidation.valid || !notesValidation.valid;

  const partnerNames = union.partnerIds
    .map((id) => archive.people[id])
    .filter(Boolean)
    .map((p) => formatFullName(p, lang))
    .join(' & ');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasLinguisticError) return;
    const sY = startYear.trim() ? Number(startYear.trim()) : undefined;
    const eY = endYear.trim() ? Number(endYear.trim()) : undefined;
    const cleanLocEn = locationEn.trim();
    const cleanLocTa = locationTa.trim();
    const cleanNotesEn = notesEn.trim();
    const cleanNotesTa = notesTa.trim();
    onSave(union.id, {
      kind,
      startYear: Number.isFinite(sY) ? sY : undefined,
      endYear: Number.isFinite(eY) ? eY : undefined,
      location: cleanLocEn || cleanLocTa || undefined,
      notes: cleanNotesEn || cleanNotesTa || undefined,
      translations: {
        location:
          cleanLocEn || cleanLocTa
            ? {
                ...(cleanLocEn ? { en: cleanLocEn } : {}),
                ...(cleanLocTa ? { ta: cleanLocTa } : {}),
              }
            : undefined,
        notes:
          cleanNotesEn || cleanNotesTa
            ? {
                ...(cleanNotesEn ? { en: cleanNotesEn } : {}),
                ...(cleanNotesTa ? { ta: cleanNotesTa } : {}),
              }
            : undefined,
      },
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.unionRecordLabel}>
      <div className="compact-modal" onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal__header">
          <div>
            <span className="eyebrow">{t.unionRecordLabel}</span>
            <h2 className="editor-modal__title">{partnerNames || t.unionRecordLabel}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="compact-modal__body">
          <div className="field-row field-row--3">
            <label className="field">
              <span>{t.unionTypeLabel}</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as UnionKind)}>
                <option value="marriage">{t.unionMarriage}</option>
                <option value="partnership">{t.unionPartnership}</option>
                <option value="other">{t.unionOther}</option>
              </select>
            </label>
            <label className="field">
              <span>{t.unionYearLabel}</span>
              <input
                type="number"
                value={startYear}
                placeholder="1946"
                onChange={(e) => setStartYear(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t.unionEndedLabel}</span>
              <input
                type="number"
                value={endYear}
                placeholder="Optional"
                onChange={(e) => setEndYear(e.target.value)}
              />
            </label>
          </div>

          <div className="bilingual-pair-box">
            <div className="field-row field-row--2">
              <label className="field">
                <span>{t.unionLocationTamilLabel}</span>
                <TransliteratedInput
                  dataTestId="input-union-modal-location-ta"
                  translitMode="inline-replace"
                  fieldContext="birthPlace"
                  value={locationTa}
                  placeholder="மதுரை"
                  invalid={!locationValidation.valid}
                  onChange={handleLocationTamilUpdate}
                  onLatinBufferChange={handleLocationBufferTyping}
                  onCommitWithLatin={handleLocationCommit}
                />
              </label>
              <label className="field">
                <span>{t.unionLocationEnglishLabel}</span>
                <TransliteratedInput
                  dataTestId="input-union-modal-location-en"
                  translitMode="companion-suggest"
                  fieldContext="birthPlace"
                  value={locationEn}
                  placeholder="Madurai / Paris"
                  invalid={!locationValidation.valid}
                  companionLocked={manualLocTa}
                  onAcceptCompanion={(taText) => {
                    setManualLocTa(false);
                    setLocationTa(taText);
                  }}
                  onChange={handleLocationEnglishUpdate}
                />
              </label>
            </div>
            {!locationValidation.valid && (
              <div className="field-error-row" data-testid="union-location-mismatch-error" role="alert">
                <span className="field-error">{locationValidation.errorMessage}</span>
                {locationValidation.suggestedTamil && (
                  <button
                    type="button"
                    className="btn-sync-pill"
                    onClick={() => {
                      setManualLocTa(false);
                      setLocationTa(locationValidation.suggestedTamil!);
                    }}
                  >
                    {lang === 'ta' ? 'ஒத்திசை:' : 'Sync:'} {locationValidation.suggestedTamil}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bilingual-pair-box">
            <div className="field-row field-row--2">
              <label className="field">
                <span>{t.unionNotesLabel} (தமிழ்)</span>
                <TransliteratedInput
                  multiline
                  rows={3}
                  dataTestId="input-union-modal-notes-ta"
                  translitMode="inline-replace"
                  fieldContext="biography"
                  value={notesTa}
                  invalid={!notesValidation.valid}
                  onChange={handleNotesTamilUpdate}
                  onLatinBufferChange={handleNotesBufferTyping}
                  onCommitWithLatin={handleNotesCommit}
                />
              </label>
              <label className="field">
                <span>{t.unionNotesLabel} (English)</span>
                <TransliteratedInput
                  multiline
                  rows={3}
                  dataTestId="input-union-modal-notes-en"
                  translitMode="companion-suggest"
                  fieldContext="biography"
                  value={notesEn}
                  invalid={!notesValidation.valid}
                  companionLocked={manualNotesTa}
                  onAcceptCompanion={(taText) => {
                    setManualNotesTa(false);
                    setNotesTa(taText);
                  }}
                  onChange={handleNotesEnglishUpdate}
                />
              </label>
            </div>
            {!notesValidation.valid && (
              <div className="field-error-row" data-testid="union-notes-mismatch-error" role="alert">
                <span className="field-error">{notesValidation.errorMessage}</span>
                {notesValidation.suggestedTamil && (
                  <button
                    type="button"
                    className="btn-sync-pill"
                    onClick={() => {
                      setManualNotesTa(false);
                      setNotesTa(notesValidation.suggestedTamil!);
                    }}
                  >
                    {lang === 'ta' ? 'ஒத்திசை:' : 'Sync:'} {notesValidation.suggestedTamil}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="editor-modal__footer editor-modal__footer--split">
            <div>
              {canDelete && onDelete && union.childIds.length === 0 && (
                !confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm btn--danger-text"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={13} strokeWidth={1.5} />
                    {t.deleteUnionLabel}
                  </button>
                ) : (
                  <div className="confirm-delete-row">
                    <button
                      type="button"
                      className="btn btn--danger btn--sm"
                      onClick={() => onDelete(union.id)}
                    >
                      {t.confirmRemove}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      {t.cancel}
                    </button>
                  </div>
                )
              )}
            </div>
            <div className="confirm-delete-row">
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                {t.cancel}
              </button>
              <button
                type="submit"
                data-testid="union-submit-btn"
                className="btn btn--brass"
                disabled={hasLinguisticError}
              >
                {t.saveChanges}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
