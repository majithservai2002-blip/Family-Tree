import React, { useEffect, useState } from 'react';
import { Briefcase, Edit3, Heart, Lock, Maximize2, Plus, Users, X } from 'lucide-react';
import { formatLocalizedFullDate } from '../engine/dateValidation';
import {
  formatFullName,
  formatLifespan,
  getDirectFatherOf,
  getParentsOf,
  getSiblingsOf,
} from '../engine/lineageGraph';
import {
  canAccessPrivatePhone,
  canEditPerson,
  canImmediateDeleteConfirmed,
} from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import { resolvePersonLocalizedField } from '../services/translationService';
import { getMediaObjectUrl, getPrivatePhone } from '../storage/archiveDb';
import type {
  FamilyArchive,
  GenderCode,
  LanguageCode,
  Person,
  PrivatePhoneRecord,
  Union,
  UserSession,
} from '../types/lineage';
import type { RelativeActionMode } from './DossierDrawer';
import { GenderTickBox } from './GenderTickBox';
import { PortraitThumb } from './PortraitThumb';
import { ProtectedPortraitCanvas } from './ProtectedPortraitCanvas';

interface ProfileModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  person: Person;
  session: UserSession | null;
  onNavigatePerson: (personId: string) => void;
  onOpenEditor: (mode: RelativeActionMode) => void;
  onQuickUpdateGender: (personId: string, gender: GenderCode) => void;
  onRequireAuth: () => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  lang,
  archive,
  person,
  session,
  onNavigatePerson,
  onOpenEditor,
  onQuickUpdateGender,
  onRequireAuth,
  onClose,
}) => {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<'overview' | 'connections'>('overview');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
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
  const directFather = getDirectFatherOf(archive, person.id);
  const siblings = getSiblingsOf(archive, person.id);
  const unions: Union[] = person.unionIds
    .map((id) => archive.unions[id])
    .filter((u): u is Union => Boolean(u));

  const editable = canEditPerson(session, person);
  const isImmediateAdmin = canImmediateDeleteConfirmed(session);
  const isOwnSubmission = Boolean(
    session && person.createdByMobile === session.mobileE164 && session.role !== 'admin',
  );

  const loadedPhoneRecord =
    phoneState?.personId === person.id ? phoneState.record : undefined;
  const visiblePrivatePhone = canAccessPrivatePhone(session, person, loadedPhoneRecord)
    ? loadedPhoneRecord?.phoneE164
    : undefined;

  const displayName = formatFullName(person, lang);
  const localizedOccupation = resolvePersonLocalizedField(person, 'occupation', lang);
  const localizedBirthPlace = resolvePersonLocalizedField(person, 'birthPlace', lang);
  const localizedRestingPlace = resolvePersonLocalizedField(person, 'restingPlace', lang);
  const localizedBiography = resolvePersonLocalizedField(person, 'biography', lang);

  const inspectFullPhoto = async () => {
    if (!person.photo) return;
    const url = await getMediaObjectUrl(person.photo.assetId);
    if (url) setLightboxUrl(url);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={displayName}
    >
      <div className="editor-modal profile-detail-modal" onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal__header">
          <div>
            <span className="eyebrow">{t.profileModalEyebrow}</span>
            <h2 className="editor-modal__title">
              {tab === 'overview' ? t.tabOverviewCalling : t.tabConnections}
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="editor-tabs">
          <button
            type="button"
            className={`editor-tab ${tab === 'overview' ? 'is-active' : ''}`}
            onClick={() => setTab('overview')}
          >
            <Briefcase size={14} strokeWidth={1.5} />
            {t.tabOverviewCalling}
          </button>
          <button
            type="button"
            className={`editor-tab ${tab === 'connections' ? 'is-active' : ''}`}
            onClick={() => setTab('connections')}
          >
            <Users size={14} strokeWidth={1.5} />
            {t.tabConnections}
          </button>
        </div>

        <div className="profile-modal-body">
          {tab === 'overview' ? (
            <div className="profile-overview-grid">
              {/* Redesigned Portrait Column: Uploaded Photograph with Individual's Name directly below */}
              <div className="profile-overview-portrait">
                <div className="profile-portrait-mount">
                  <PortraitThumb person={person} size="xl" className="profile-portrait-thumb" />
                  {person.photo && (
                    <button
                      type="button"
                      className="profile-portrait-zoom-btn"
                      title={t.inspectPortrait}
                      onClick={() => void inspectFullPhoto()}
                    >
                      <Maximize2 size={12} strokeWidth={1.6} />
                    </button>
                  )}
                </div>

                <h3 className="profile-portrait-name" data-testid="profile-modal-name">
                  {displayName}
                </h3>

                <p className="dossier-dates mono-num">{formatLifespan(person, lang)}</p>
                {directFather && (
                  <span className="profile-father-sub">
                    {t.fatherMetaLabel(formatFullName(directFather, lang))}
                  </span>
                )}
                {person.representativeMobile && (
                  <span className="kinship-pill rep-pill" data-testid="profile-representative-badge">
                    {t.repBadgeLabel(person.representativeName || person.representativeMobile)}
                  </span>
                )}
                {isOwnSubmission && <span className="kinship-pill">{t.ownEntryBadge}</span>}
              </div>

              <div className="profile-overview-details">
                <div className="subpanel-box">
                  <span className="section-label">{t.genderLabel}</span>
                  <GenderTickBox
                    lang={lang}
                    value={person.gender}
                    compact
                    testIdPrefix="profile-gender"
                    onChange={(nextGender) => {
                      if (!session) {
                        onRequireAuth();
                        return;
                      }
                      onQuickUpdateGender(person.id, nextGender);
                    }}
                  />
                </div>

                {localizedOccupation && (
                  <div className="subpanel-box calling-highlight-box">
                    <span className="section-label">{t.occupationLabel}</span>
                    <div className="calling-value">{localizedOccupation}</div>
                  </div>
                )}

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
                    <div data-testid="profile-private-phone">
                      <dt className="private-label-row">
                        <Lock size={11} strokeWidth={1.6} className="brass-icon" />
                        {t.privateContactLabel}
                      </dt>
                      <dd className="mono-num">{visiblePrivatePhone}</dd>
                    </div>
                  )}
                </dl>

                {localizedBiography && (
                  <div className="dossier-section">
                    <h3 className="section-label">{t.biographicalNotes}</h3>
                    <p className="dossier-bio">{localizedBiography}</p>
                  </div>
                )}

                <div className="attribution-footnote mono-num">
                  Author:{' '}
                  {person.createdByMobile === archive.adminMobile
                    ? t.roleAdmin
                    : person.createdByMobile}
                </div>
              </div>
            </div>
          ) : (
            <div className="profile-connections-grid">
              <div className="profile-connections-identity">
                <PortraitThumb person={person} size="sm" />
                <div>
                  <h3 className="profile-portrait-name profile-portrait-name--compact">
                    {displayName}
                  </h3>
                  <span className="dossier-dates mono-num">{formatLifespan(person, lang)}</span>
                </div>
              </div>

              <section className="dossier-section">
                <div className="section-header-row">
                  <h3 className="section-label">{t.parentsLabel}</h3>
                  {parents.length < 2 && (
                    <button
                      type="button"
                      className="text-action-btn"
                      onClick={() => {
                        if (!session) return onRequireAuth();
                        onClose();
                        onOpenEditor({ kind: 'add-parents', childId: person.id });
                      }}
                    >
                      <Plus size={12} strokeWidth={1.6} />
                      {parents.length === 0 ? t.addParents : t.addSecondParent}
                    </button>
                  )}
                </div>
                {parents.length > 0 ? (
                  <div className="relative-chip-list">
                    {parents.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="relative-chip"
                        onClick={() => {
                          onNavigatePerson(p.id);
                          onClose();
                        }}
                      >
                        <PortraitThumb person={p} size="xs" />
                        <div className="relative-chip__text">
                          <span className="relative-chip__name">{formatFullName(p, lang)}</span>
                          <span className="relative-chip__meta">{formatLifespan(p, lang)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="empty-inline-note">{t.noParentsNote}</p>
                )}
              </section>

              <section className="dossier-section">
                <div className="section-header-row">
                  <h3 className="section-label">{t.unionsDescendantsLabel}</h3>
                  <button
                    type="button"
                    className="text-action-btn"
                    onClick={() => {
                      if (!session) return onRequireAuth();
                      onClose();
                      onOpenEditor({ kind: 'add-spouse', personId: person.id });
                    }}
                  >
                    <Heart size={12} strokeWidth={1.6} />
                    {t.addSpouse}
                  </button>
                </div>
                {unions.length > 0 ? (
                  <div className="union-cards">
                    {unions.map((u) => {
                      const partners = u.partnerIds
                        .filter((id) => id !== person.id)
                        .map((id) => archive.people[id])
                        .filter(Boolean);
                      const children = u.childIds
                        .map((id) => archive.people[id])
                        .filter(Boolean);
                      return (
                        <div key={u.id} className="union-card">
                          {partners.map((partner) => (
                            <button
                              key={partner.id}
                              type="button"
                              className="relative-chip"
                              onClick={() => {
                                onNavigatePerson(partner.id);
                                onClose();
                              }}
                            >
                              <PortraitThumb person={partner} size="xs" />
                              <div className="relative-chip__text">
                                <span className="relative-chip__name">
                                  {formatFullName(partner, lang)}
                                </span>
                                <span className="relative-chip__meta">
                                  {formatLifespan(partner, lang)}
                                </span>
                              </div>
                            </button>
                          ))}
                          {children.map((child) => (
                            <button
                              key={child.id}
                              type="button"
                              className="relative-chip"
                              onClick={() => {
                                onNavigatePerson(child.id);
                                onClose();
                              }}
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
                      );
                    })}
                  </div>
                ) : (
                  <p className="empty-inline-note">{t.noUnionsNote}</p>
                )}
              </section>

              <section className="dossier-section">
                <div className="section-header-row">
                  <h3 className="section-label">{t.siblingsLabel}</h3>
                  <button
                    type="button"
                    data-testid="profile-add-sibling-btn"
                    className="text-action-btn"
                    onClick={() => {
                      if (!session) return onRequireAuth();
                      onClose();
                      onOpenEditor({ kind: 'add-sibling', personId: person.id });
                    }}
                  >
                    <Users size={12} strokeWidth={1.6} />
                    {t.addSibling}
                  </button>
                </div>
                {siblings.length > 0 ? (
                  <div className="relative-chip-list">
                    {siblings.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className="relative-chip"
                        onClick={() => {
                          onNavigatePerson(s.id);
                          onClose();
                        }}
                      >
                        <PortraitThumb person={s} size="xs" />
                        <div className="relative-chip__text">
                          <span className="relative-chip__name">{formatFullName(s, lang)}</span>
                          <span className="relative-chip__meta">{formatLifespan(s, lang)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="empty-inline-note">{t.noSiblingsNote}</p>
                )}
              </section>
            </div>
          )}
        </div>

        <div className="editor-modal__footer editor-modal__footer--split">
          <div>
            {!editable && <span className="rbac-hint">{t.editOnlyAuthorizedHint}</span>}
          </div>

          <div className="confirm-delete-row">
            {editable ? (
              <button
                type="button"
                data-testid="profile-modal-edit-btn"
                className="btn btn--brass btn--sm"
                onClick={() => {
                  onClose();
                  onOpenEditor({ kind: 'edit', personId: person.id });
                }}
              >
                <Edit3 size={13} strokeWidth={1.5} />
                {isImmediateAdmin ? t.editProfile : t.submitEdit}
              </button>
            ) : !session ? (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => {
                  onClose();
                  onRequireAuth();
                }}
              >
                {t.signIn}
              </button>
            ) : null}
            <button type="button" className="btn btn--secondary btn--sm" onClick={onClose}>
              {t.closeLabel}
            </button>
          </div>
        </div>
      </div>

      {lightboxUrl && (
        <div
          className="modal-backdrop"
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label={displayName}
        >
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <ProtectedPortraitCanvas
              src={lightboxUrl}
              alt={displayName}
              className="lightbox-card__img"
              fit="contain"
              watermark
            />
            <div className="lightbox-card__caption">
              <div>
                <strong>{displayName}</strong>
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
    </div>
  );
};
