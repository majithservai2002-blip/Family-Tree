import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  ChevronRight,
  Edit3,
  Heart,
  ImagePlus,
  Lock,
  Maximize2,
  Plus,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatLocalizedFullDate } from '../engine/dateValidation';
import {
  computeKinshipLabel,
  formatFullName,
  formatLifespan,
  getParentsOf,
  getSiblingsOf,
} from '../engine/lineageGraph';
import {
  canAccessPrivatePhone,
  canEditPerson,
  canEditUnion,
  isAdminSession,
} from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import {
  resolvePersonLocalizedField,
  resolveUnionLocalizedField,
} from '../services/translationService';
import { getMediaObjectUrl, getPrivatePhone, processAndStorePortrait } from '../storage/archiveDb';
import type {
  FamilyArchive,
  GenderCode,
  LanguageCode,
  Person,
  PhotoReference,
  PrivatePhoneRecord,
  Union,
  UserSession,
} from '../types/lineage';
import { GenderTickBox } from './GenderTickBox';
import { PortraitThumb } from './PortraitThumb';
import { ProtectedPortraitCanvas } from './ProtectedPortraitCanvas';

export type RelativeActionMode =
  | { kind: 'edit'; personId: string }
  | { kind: 'add-spouse'; personId: string; attachToUnionId?: string }
  | { kind: 'add-child'; parentId: string; unionId?: string }
  | { kind: 'add-parents'; childId: string }
  | { kind: 'add-sibling'; personId: string };

interface DossierDrawerProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  person: Person;
  session: UserSession | null;
  anchorPersonId?: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigatePerson: (personId: string) => void;
  onOpenProfileModal: (personId: string) => void;
  onOpenEditor: (mode: RelativeActionMode) => void;
  onOpenUnionEditor: (unionId: string) => void;
  onQuickUploadPhoto: (personId: string, photo: PhotoReference) => void;
  onQuickUpdateGender: (personId: string, gender: GenderCode) => void;
  onRequireAuth: () => void;
}

export const DossierDrawer: React.FC<DossierDrawerProps> = ({
  lang,
  archive,
  person,
  session,
  anchorPersonId,
  collapsed,
  onToggleCollapse,
  onNavigatePerson,
  onOpenProfileModal,
  onOpenEditor,
  onOpenUnionEditor,
  onQuickUploadPhoto,
  onQuickUpdateGender,
  onRequireAuth,
}) => {
  const t = getTranslations(lang);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [phoneState, setPhoneState] = useState<{
    personId: string;
    record?: PrivatePhoneRecord;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void getPrivatePhone(person.id).then((record) => {
      if (active) setPhoneState({ personId: person.id, record });
    });
    return () => {
      active = false;
    };
  }, [person.id]);

  const parents = getParentsOf(archive, person.id);
  const siblings = getSiblingsOf(archive, person.id);
  const unions: Union[] = person.unionIds
    .map((id) => archive.unions[id])
    .filter((u): u is Union => Boolean(u));

  const parentUnion = person.parentUnionId ? archive.unions[person.parentUnionId] : undefined;
  const canAddMoreParents = !parentUnion || parentUnion.partnerIds.length < 2;

  const kinshipFromAnchor =
    anchorPersonId && anchorPersonId !== person.id
      ? computeKinshipLabel(archive, anchorPersonId, person.id, lang)
      : undefined;

  const editable = canEditPerson(session, person);
  const isAdmin = isAdminSession(session);
  const loadedPhoneRecord = phoneState?.personId === person.id ? phoneState.record : undefined;
  const visiblePrivatePhone = canAccessPrivatePhone(session, person, loadedPhoneRecord)
    ? loadedPhoneRecord?.phoneE164
    : undefined;

  const handleDirectDrop = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!session) {
      onRequireAuth();
      return;
    }
    if (!editable) {
      setUploadError(t.adminOnlyDeleteHint);
      return;
    }
    setUploadError(null);
    try {
      const ref = await processAndStorePortrait(file);
      onQuickUploadPhoto(person.id, ref);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload portrait.');
    }
  };

  const openFullPortrait = async () => {
    if (!person.photo) return;
    const url = await getMediaObjectUrl(person.photo.assetId);
    if (url) setLightboxUrl(url);
  };

  const guardAction = (fn: () => void) => {
    if (!session) {
      onRequireAuth();
      return;
    }
    fn();
  };

  const localizedBirthPlace = resolvePersonLocalizedField(person, 'birthPlace', lang);
  const localizedRestingPlace = resolvePersonLocalizedField(person, 'restingPlace', lang);
  const localizedBiography = resolvePersonLocalizedField(person, 'biography', lang);

  if (collapsed) {
    return (
      <button
        type="button"
        className="dossier-collapsed-tab"
        onClick={onToggleCollapse}
        title={t.dossierTitle}
      >
        <PortraitThumb person={person} size="xs" />
        <span className="dossier-collapsed-tab__name">{formatFullName(person, lang)}</span>
      </button>
    );
  }

  return (
    <>
      <aside className="dossier-drawer" aria-label={t.dossierTitle}>
        <div className="dossier-drawer__topbar">
          <span className="eyebrow">{t.dossierTitle}</span>
          <div className="dossier-drawer__top-actions">
            <button
              type="button"
              className="icon-btn"
              title={t.openFullProfile}
              onClick={() => onOpenProfileModal(person.id)}
            >
              <Briefcase size={15} strokeWidth={1.5} />
            </button>
            {editable && (
              <button
                type="button"
                className="icon-btn"
                title={isAdmin ? t.editProfile : t.submitEdit}
                onClick={() => onOpenEditor({ kind: 'edit', personId: person.id })}
              >
                <Edit3 size={15} strokeWidth={1.5} />
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              title={t.closeLabel}
              onClick={onToggleCollapse}
            >
              <ChevronRight size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="dossier-scroll">
          {/* Hero Portrait + Unified Identity (Occupation strictly hidden here, shown in double-click modal) */}
          <div className="dossier-hero">
            <div
              className={`dossier-portrait-frame ${dropActive ? 'is-drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDropActive(false);
                void handleDirectDrop(e.dataTransfer.files);
              }}
            >
              <PortraitThumb person={person} size="lg" />
              <div className="dossier-portrait-frame__overlay">
                {(!session || editable) && (
                  <label className="portrait-pill-btn" title={t.uploadPhoto}>
                    <ImagePlus size={13} strokeWidth={1.5} />
                    <span>{person.photo ? t.changePhoto : t.uploadPhoto}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      hidden
                      onChange={(e) => {
                        void handleDirectDrop(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
                {person.photo && (
                  <button
                    type="button"
                    className="portrait-pill-btn"
                    title={t.inspectPortrait}
                    onClick={() => void openFullPortrait()}
                  >
                    <Maximize2 size={13} strokeWidth={1.5} />
                  </button>
                )}
              </div>
            </div>

            {uploadError && <p className="field-error">{uploadError}</p>}

            <div className="dossier-identity">
              {kinshipFromAnchor && (
                <span className="kinship-pill">{kinshipFromAnchor}</span>
              )}
              {person.representativeMobile && (
                <span className="kinship-pill rep-pill" data-testid="dossier-representative-badge">
                  {t.repBadgeLabel(person.representativeName || person.representativeMobile)}
                </span>
              )}
              <h2 className="dossier-name">{formatFullName(person, lang)}</h2>
              <p className="dossier-dates mono-num">{formatLifespan(person, lang)}</p>
              <div className="dossier-quick-gender">
                <GenderTickBox
                  lang={lang}
                  value={person.gender}
                  compact
                  testIdPrefix="dossier-gender"
                  onChange={(nextGender) =>
                    guardAction(() => onQuickUpdateGender(person.id, nextGender))
                  }
                />
              </div>
              <button
                type="button"
                className="text-action-btn dossier-calling-link"
                onClick={() => onOpenProfileModal(person.id)}
              >
                <Briefcase size={12} strokeWidth={1.5} />
                {t.openFullProfile}
              </button>
              <span className="dossier-dblclick-note">{t.doubleClickHint}</span>
            </div>
          </div>

          {/* Vital Records */}
          {(person.birthDate ||
            localizedBirthPlace ||
            visiblePrivatePhone ||
            (!person.isLiving && (person.deathDate || localizedRestingPlace))) && (
            <section className="dossier-section">
              <h3 className="section-label">{t.vitalChronicle}</h3>
              <dl className="vital-grid">
                {(person.birthDate || person.birthYear) && (
                  <div>
                    <dt>{t.bornLabel}</dt>
                    <dd>{formatLocalizedFullDate(person.birthDate, lang) || person.birthYear}</dd>
                  </div>
                )}
                {localizedBirthPlace && (
                  <div>
                    <dt>{t.birthplaceLabel}</dt>
                    <dd>{localizedBirthPlace}</dd>
                  </div>
                )}
                {!person.isLiving && (person.deathDate || person.deathYear) && (
                  <div>
                    <dt>{t.passedLabel}</dt>
                    <dd>{formatLocalizedFullDate(person.deathDate, lang) || person.deathYear}</dd>
                  </div>
                )}
                {!person.isLiving && localizedRestingPlace && (
                  <div>
                    <dt>{t.restingLabel}</dt>
                    <dd>{localizedRestingPlace}</dd>
                  </div>
                )}
                {visiblePrivatePhone && (
                  <div data-testid="dossier-private-phone">
                    <dt className="private-label-row">
                      <Lock size={11} strokeWidth={1.6} className="brass-icon" />
                      {t.privateContactLabel}
                    </dt>
                    <dd className="mono-num">{visiblePrivatePhone}</dd>
                  </div>
                )}
              </dl>
            </section>
          )}

          {localizedBiography && (
            <section className="dossier-section">
              <h3 className="section-label">{t.biographicalNotes}</h3>
              <p className="dossier-bio">{localizedBiography}</p>
            </section>
          )}

          {/* Parents */}
          <section className="dossier-section">
            <div className="section-header-row">
              <h3 className="section-label">{t.parentsLabel}</h3>
              {canAddMoreParents && (
                <button
                  type="button"
                  className="text-action-btn"
                  onClick={() =>
                    guardAction(() => onOpenEditor({ kind: 'add-parents', childId: person.id }))
                  }
                >
                  <Plus size={12} strokeWidth={1.6} />
                  {parents.length === 0 ? t.addParents : t.addSecondParent}
                </button>
              )}
            </div>

            {parents.length > 0 ? (
              <div className="relative-chip-list">
                {parents.map((parent) => (
                  <button
                    key={parent.id}
                    type="button"
                    className="relative-chip"
                    onClick={() => onNavigatePerson(parent.id)}
                  >
                    <PortraitThumb person={parent} size="xs" />
                    <div className="relative-chip__text">
                      <span className="relative-chip__name">{formatFullName(parent, lang)}</span>
                      <span className="relative-chip__meta">{formatLifespan(parent, lang)}</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="empty-inline-note">{t.noParentsNote}</p>
            )}
          </section>

          {/* Spouses & Unions + Children */}
          <section className="dossier-section">
            <div className="section-header-row">
              <h3 className="section-label">{t.unionsDescendantsLabel}</h3>
              <button
                type="button"
                className="text-action-btn"
                onClick={() =>
                  guardAction(() => onOpenEditor({ kind: 'add-spouse', personId: person.id }))
                }
              >
                <Heart size={12} strokeWidth={1.6} />
                {t.addSpouse}
              </button>
            </div>

            {unions.length > 0 ? (
              <div className="union-cards">
                {unions.map((union) => {
                  const otherPartners = union.partnerIds
                    .filter((id) => id !== person.id)
                    .map((id) => archive.people[id])
                    .filter((p): p is Person => Boolean(p));
                  const children = union.childIds
                    .map((id) => archive.people[id])
                    .filter((p): p is Person => Boolean(p));

                  const localizedUnionLocation = resolveUnionLocalizedField(union, 'location', lang);
                  const localizedUnionNotes = resolveUnionLocalizedField(union, 'notes', lang);
                  const unionYears = [
                    union.startYear ? `${union.startYear}` : undefined,
                    union.endYear ? `– ${union.endYear}` : undefined,
                    localizedUnionLocation,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <div key={union.id} className="union-card">
                      <div className="union-card__header">
                        {otherPartners.length > 0 ? (
                          otherPartners.map((partner) => (
                            <button
                              key={partner.id}
                              type="button"
                              className="relative-chip relative-chip--compact"
                              onClick={() => onNavigatePerson(partner.id)}
                            >
                              <PortraitThumb person={partner} size="xs" />
                              <div className="relative-chip__text">
                                <span className="relative-chip__name">
                                  {formatFullName(partner, lang)}
                                </span>
                                <span className="relative-chip__meta">
                                  {unionYears || formatLifespan(partner, lang)}
                                </span>
                              </div>
                            </button>
                          ))
                        ) : (
                          <div className="union-card__solo">
                            <span>{t.soloBranch}</span>
                            <button
                              type="button"
                              className="text-action-btn"
                              onClick={() =>
                                guardAction(() =>
                                  onOpenEditor({
                                    kind: 'add-spouse',
                                    personId: person.id,
                                    attachToUnionId: union.id,
                                  }),
                                )
                              }
                            >
                              <UserPlus size={12} strokeWidth={1.5} />
                              {t.addCoParent}
                            </button>
                          </div>
                        )}

                        {canEditUnion(session, union) && (
                          <button
                            type="button"
                            className="icon-btn icon-btn--subtle"
                            title={t.unionRecordLabel}
                            onClick={() => onOpenUnionEditor(union.id)}
                          >
                            <Edit3 size={13} strokeWidth={1.5} />
                          </button>
                        )}
                      </div>

                      {localizedUnionNotes && <p className="union-card__notes">{localizedUnionNotes}</p>}

                      <div className="union-card__children">
                        <div className="union-card__children-head">
                          <span>{t.childrenCount(children.length)}</span>
                          <button
                            type="button"
                            className="text-action-btn"
                            onClick={() =>
                              guardAction(() =>
                                onOpenEditor({
                                  kind: 'add-child',
                                  parentId: person.id,
                                  unionId: union.id,
                                }),
                              )
                            }
                          >
                            <Plus size={12} strokeWidth={1.6} />
                            {t.addChild}
                          </button>
                        </div>

                        {children.length > 0 ? (
                          <div className="relative-chip-list">
                            {children.map((child) => (
                              <button
                                key={child.id}
                                type="button"
                                className="relative-chip"
                                onClick={() => onNavigatePerson(child.id)}
                              >
                                <PortraitThumb person={child} size="xs" />
                                <div className="relative-chip__text">
                                  <span className="relative-chip__name">
                                    {formatFullName(child, lang)}
                                  </span>
                                  <span className="relative-chip__meta">
                                    {formatLifespan(child, lang)}
                                  </span>
                                </div>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="empty-inline-note">{t.noChildrenNote}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-union-actions">
                <p className="empty-inline-note">{t.noUnionsNote}</p>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() =>
                    guardAction(() => onOpenEditor({ kind: 'add-child', parentId: person.id }))
                  }
                >
                  <Plus size={13} strokeWidth={1.5} />
                  {t.addChild}
                </button>
              </div>
            )}
          </section>

          {/* Siblings */}
          <section className="dossier-section">
            <div className="section-header-row">
              <h3 className="section-label">{t.siblingsLabel}</h3>
              <button
                type="button"
                data-testid="dossier-add-sibling-btn"
                className="text-action-btn"
                onClick={() =>
                  guardAction(() => onOpenEditor({ kind: 'add-sibling', personId: person.id }))
                }
              >
                <Users size={12} strokeWidth={1.5} />
                {t.addSibling}
              </button>
            </div>
            {siblings.length > 0 ? (
              <div className="relative-chip-list">
                {siblings.map((sib) => (
                  <button
                    key={sib.id}
                    type="button"
                    className="relative-chip"
                    onClick={() => onNavigatePerson(sib.id)}
                  >
                    <PortraitThumb person={sib} size="xs" />
                    <div className="relative-chip__text">
                      <span className="relative-chip__name">{formatFullName(sib, lang)}</span>
                      <span className="relative-chip__meta">{formatLifespan(sib, lang)}</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="empty-inline-note">{t.noSiblingsNote}</p>
            )}
          </section>
        </div>

        {/* Footer RBAC Actions (Standard views strictly permit Edit only; deletion is inside Admin Settings) */}
        <div className="dossier-drawer__footer">
          {!session ? (
            <button
              type="button"
              className="btn btn--brass btn--sm"
              onClick={onRequireAuth}
            >
              {t.signIn}
            </button>
          ) : editable ? (
            <button
              type="button"
              data-testid="dossier-edit-btn"
              className="btn btn--secondary btn--sm"
              onClick={() => onOpenEditor({ kind: 'edit', personId: person.id })}
            >
              <Edit3 size={13} strokeWidth={1.5} />
              {isAdmin ? t.editProfile : t.submitEdit}
            </button>
          ) : (
            <span className="rbac-hint">{t.editOnlyAuthorizedHint}</span>
          )}
        </div>
      </aside>

      {lightboxUrl && (
        <div
          className="modal-backdrop"
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label={formatFullName(person, lang)}
        >
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <ProtectedPortraitCanvas
              src={lightboxUrl}
              alt={formatFullName(person, lang)}
              className="lightbox-card__img"
              fit="contain"
              watermark
            />
            <div className="lightbox-card__caption">
              <div>
                <strong>{formatFullName(person, lang)}</strong>
                <span>{formatLifespan(person, lang)}</span>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setLightboxUrl(null)}
              >
                {t.closeLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
