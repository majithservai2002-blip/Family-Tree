import React, { useMemo, useState } from 'react';
import { GitBranch, Lock, Pencil, Search, UserCheck, X } from 'lucide-react';
import {
  computeKinshipLabel,
  formatFullName,
  formatLifespan,
  searchProfilesByIndividualAndFather,
} from '../engine/lineageGraph';
import { canEditPerson } from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import { resolvePersonLocalizedField } from '../services/translationService';
import type { FamilyArchive, LanguageCode, UserSession } from '../types/lineage';
import { PortraitThumb } from './PortraitThumb';

interface DirectoryModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  session: UserSession | null;
  focusedPersonId?: string;
  onSelectPerson: (personId: string) => void;
  onEditPerson?: (personId: string) => void;
  onClose: () => void;
}

export const DirectoryModal: React.FC<DirectoryModalProps> = ({
  lang,
  archive,
  session,
  focusedPersonId,
  onSelectPerson,
  onEditPerson,
  onClose,
}) => {
  const t = getTranslations(lang);
  const [individualQuery, setIndividualQuery] = useState('');
  const [fatherQuery, setFatherQuery] = useState('');

  const results = useMemo(
    () => searchProfilesByIndividualAndFather(archive, individualQuery, fatherQuery, 3),
    [archive, individualQuery, fatherQuery],
  );

  const emptyQuerySummary = [individualQuery.trim(), fatherQuery.trim()].filter(Boolean).join(' + ');

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.indexSearch}
    >
      <div className="directory-modal directory-modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="directory-modal__header">
          <div className="directory-modal__header-title">
            <span className="eyebrow">{t.threeGenSearchBadge}</span>
            <h2 className="editor-modal__title">{t.indexSearch}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={17} strokeWidth={1.5} />
          </button>
        </div>

        <div className="directory-dual-search">
          <label className="field">
            <span className="private-label-row">
              <Search size={12} strokeWidth={1.5} className="brass-icon" />
              {t.searchIndividualLabel}
            </span>
            <input
              type="text"
              data-testid="search-individual-input"
              value={individualQuery}
              placeholder={t.searchPlaceholder}
              onChange={(e) => setIndividualQuery(e.target.value)}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="private-label-row">
              <GitBranch size={12} strokeWidth={1.5} className="brass-icon" />
              {t.searchFatherLabel}
            </span>
            <input
              type="text"
              data-testid="search-father-input"
              value={fatherQuery}
              placeholder={t.searchFatherPlaceholder}
              onChange={(e) => setFatherQuery(e.target.value)}
            />
          </label>
        </div>

        <div className="directory-modal__list">
          {results.length > 0 ? (
            results.map((match) => {
              const { person, directFather, matchedFatherAncestor, matchedGenerationDepth } = match;
              const kinship = focusedPersonId
                ? computeKinshipLabel(archive, focusedPersonId, person.id, lang)
                : undefined;
              const localizedBirthPlace = resolvePersonLocalizedField(person, 'birthPlace', lang);
              const editable = canEditPerson(session, person);
              return (
                <div
                  key={person.id}
                  data-testid={`directory-result-${person.id}`}
                  className={`directory-item ${
                    person.id === focusedPersonId ? 'is-focused' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="directory-item__select"
                    onClick={() => {
                      onSelectPerson(person.id);
                      onClose();
                    }}
                  >
                    <PortraitThumb person={person} size="sm" />
                    <div className="directory-item__main">
                      <strong>{formatFullName(person, lang)}</strong>
                      <span>
                        {formatLifespan(person, lang)}
                        {localizedBirthPlace ? ` · ${localizedBirthPlace}` : ''}
                        {directFather
                          ? ` · ${t.fatherMetaLabel(formatFullName(directFather, lang))}`
                          : ''}
                      </span>
                    </div>
                  </button>
                  <div className="directory-item__badges">
                    {matchedGenerationDepth && matchedFatherAncestor && (
                      <span className="gen-match-pill">
                        <UserCheck size={11} strokeWidth={1.6} />
                        {t.matchedGenDepth(
                          matchedGenerationDepth,
                          formatFullName(matchedFatherAncestor, lang),
                        )}
                      </span>
                    )}
                    {kinship && <span className="kinship-pill">{kinship}</span>}
                    {editable && onEditPerson ? (
                      <div className="directory-item__actions">
                        <button
                          type="button"
                          className="admin-action-btn"
                          data-testid={`directory-edit-${person.id}`}
                          onClick={() => {
                            onEditPerson(person.id);
                            onClose();
                          }}
                          title={t.editProfile}
                        >
                          <Pencil size={12} strokeWidth={1.6} />
                        </button>
                      </div>
                    ) : (
                      session && (
                        <span
                          className="directory-lock-badge"
                          title={t.readOnlyAuthorHint}
                          aria-label={t.readOnlyAuthorHint}
                        >
                          <Lock size={11} strokeWidth={1.6} />
                        </span>
                      )
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <p className="empty-inline-note empty-directory">
              {t.noSearchMatches(emptyQuerySummary || '...')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
