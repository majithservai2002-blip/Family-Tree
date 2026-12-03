import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Download,
  History,
  KeyRound,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import {
  evaluatePersonDeletionEligibility,
  formatFullName,
  formatLifespan,
  getParentsOf,
  getSpousesOf,
} from '../engine/lineageGraph';
import { isAdminSession } from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import { getConfiguredAdminMobile, setConfiguredAdminMobile } from '../services/authService';
import {
  clearCustomEntrySound,
  getEntrySoundState,
  setCustomEntrySoundFile,
  subscribeEntrySound,
} from '../services/soundService';
import { exportArchiveBundle } from '../storage/archiveDb';
import type {
  ArchiveGovernanceSettings,
  DeletedPersonRecord,
  FamilyArchive,
  LanguageCode,
  PendingSubmission,
  Person,
  UserSession,
  ViewMode,
} from '../types/lineage';
import { PortraitThumb } from './PortraitThumb';

interface AdminSettingsModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  session: UserSession | null;
  submissions: PendingSubmission[];
  onDeletePerson: (personId: string) => Promise<void> | void;
  onApproveDeleteSubmission: (submission: PendingSubmission) => Promise<void> | void;
  onRejectSubmission: (submission: PendingSubmission) => Promise<void> | void;
  onAdminMobileChanged: (nextAdminMobile: string) => void;
  onUpdateArchiveSettings: (nextSettings: ArchiveGovernanceSettings) => void;
  onUpdateArchiveMeta: (title: string, subtitle?: string) => void;
  onRevokeRepresentative: (personId: string) => void;
  onClearDeletedLog: () => void;
  onSelectPerson: (personId: string) => void;
  onClose: () => void;
}

interface PendingConfirmTarget {
  person: Person;
  submission?: PendingSubmission;
}

type AdminTab = 'controls' | 'delete' | 'deleted';

function formatDeletedPersonName(rec: DeletedPersonRecord, lang: LanguageCode): string {
  const localized = rec.translations?.name?.[lang]?.trim();
  if (localized) return localized;
  const fallback = rec.translations?.name?.[lang === 'ta' ? 'en' : 'ta']?.trim();
  return rec.name || fallback || rec.id;
}

function formatDeletedLifespan(rec: DeletedPersonRecord, lang: LanguageCode): string {
  if (rec.birthYear && rec.deathYear) return `${rec.birthYear} – ${rec.deathYear}`;
  if (rec.birthYear) return lang === 'ta' ? `பிறப்பு ${rec.birthYear}` : `b. ${rec.birthYear}`;
  if (rec.deathYear) return lang === 'ta' ? `மறைவு ${rec.deathYear}` : `d. ${rec.deathYear}`;
  return '—';
}

export const AdminSettingsModal: React.FC<AdminSettingsModalProps> = ({
  lang,
  archive,
  session,
  submissions,
  onDeletePerson,
  onApproveDeleteSubmission,
  onRejectSubmission,
  onAdminMobileChanged,
  onUpdateArchiveSettings,
  onUpdateArchiveMeta,
  onRevokeRepresentative,
  onClearDeletedLog,
  onSelectPerson,
  onClose,
}) => {
  const t = getTranslations(lang);
  const [activeTab, setActiveTab] = useState<AdminTab>('delete');
  const [searchQuery, setSearchQuery] = useState('');
  const [deletedSearchQuery, setDeletedSearchQuery] = useState('');
  const [adminMobileInput, setAdminMobileInput] = useState(() => getConfiguredAdminMobile());
  const [titleInput, setTitleInput] = useState(archive.title);
  const [subtitleInput, setSubtitleInput] = useState(archive.subtitle ?? '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<PendingConfirmTarget | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [soundState, setSoundState] = useState(() => getEntrySoundState());

  React.useEffect(() => subscribeEntrySound(setSoundState), []);

  const settings = archive.settings ?? {};
  const drmEnabled = settings.drmEnabled ?? true;
  const allowMemberSubmissions = settings.allowMemberSubmissions ?? true;
  const allowGuestView = settings.allowGuestView ?? true;
  const defaultViewMode: ViewMode = settings.defaultViewMode ?? 'progressive';

  const pendingDeleteRequests = useMemo(
    () => submissions.filter((s) => s.status === 'pending' && s.action === 'delete-person'),
    [submissions],
  );

  const memberRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(archive.people)
      .filter((person) => {
        if (!q) return true;
        const searchable = [
          person.name,
          person.translations?.name?.en,
          person.translations?.name?.ta,
          person.birthYear ? String(person.birthYear) : undefined,
          person.deathYear ? String(person.deathYear) : undefined,
          person.createdByMobile,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return searchable.includes(q);
      })
      .sort((a, b) => {
        const elA = evaluatePersonDeletionEligibility(archive, a.id);
        const elB = evaluatePersonDeletionEligibility(archive, b.id);
        if (elA.allowed !== elB.allowed) return elA.allowed ? -1 : 1;
        return (a.birthYear ?? 9999) - (b.birthYear ?? 9999);
      })
      .map((person) => ({
        person,
        eligibility: evaluatePersonDeletionEligibility(archive, person.id),
      }));
  }, [archive, searchQuery]);

  const representativeEntries = useMemo(
    () =>
      Object.values(archive.people).filter(
        (p) => Boolean(p.isExternalFamily && p.representativeMobile),
      ),
    [archive.people],
  );

  const deletedEntries = useMemo(() => {
    const q = deletedSearchQuery.trim().toLowerCase();
    return (archive.deletedPeople ?? []).filter((rec) => {
      if (!q) return true;
      return [
        rec.name,
        rec.translations?.name?.en,
        rec.translations?.name?.ta,
        rec.deletedByMobile,
        rec.birthYear ? String(rec.birthYear) : undefined,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [archive.deletedPeople, deletedSearchQuery]);

  if (!isAdminSession(session)) {
    return null;
  }

  const handleSaveAdminNumber = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const normalized = setConfiguredAdminMobile(adminMobileInput);
      setAdminMobileInput(normalized);
      onAdminMobileChanged(normalized);
      setStatusMsg(
        lang === 'ta'
          ? `நிர்வாகி எண் ${normalized} என அமைக்கப்பட்டது.`
          : `Administrator mobile configured to ${normalized}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid mobile number.');
    }
  };

  const handleSaveTitle = () => {
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) return;
    onUpdateArchiveMeta(cleanTitle, subtitleInput.trim() || undefined);
    setStatusMsg(
      lang === 'ta' ? 'ஆவணத் தலைப்பு சேமிக்கப்பட்டது.' : 'Archive title & subtitle updated.',
    );
  };

  const handleExportBackup = async () => {
    const bundle = await exportArchiveBundle(archive);
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${archive.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'lineage'}.heirloom.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExecuteConfirmedDelete = async () => {
    if (!confirmTarget) return;
    setErrorMsg(null);
    setBusyDelete(true);
    try {
      if (confirmTarget.submission) {
        await onApproveDeleteSubmission(confirmTarget.submission);
      } else {
        await onDeletePerson(confirmTarget.person.id);
      }
      setStatusMsg(
        lang === 'ta'
          ? `"${formatFullName(confirmTarget.person, lang)}" நீக்கப்பட்டு நீக்கப்பட்ட பெயர்கள் பட்டியலில் பதியப்பட்டது.`
          : `Permanently removed "${formatFullName(confirmTarget.person, lang)}" and logged in Deleted Names.`,
      );
      setConfirmTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete record.');
      setConfirmTarget(null);
    } finally {
      setBusyDelete(false);
    }
  };

  const confirmParents = confirmTarget ? getParentsOf(archive, confirmTarget.person.id) : [];
  const confirmSpouses = confirmTarget ? getSpousesOf(archive, confirmTarget.person.id) : [];
  const confirmEligibility = confirmTarget
    ? evaluatePersonDeletionEligibility(archive, confirmTarget.person.id)
    : null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.adminSettingsTitle}
      data-testid="admin-settings-modal"
    >
      <div
        className="directory-modal admin-settings-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="editor-modal__header">
          <div>
            <span className="eyebrow private-label-row">
              <ShieldCheck size={12} strokeWidth={1.7} className="brass-icon" />
              {t.adminSettingsEyebrow}
            </span>
            <h2 className="editor-modal__title">{t.adminSettingsTitle}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        {/* Section Tabs: Software Controls | Delete Profiles | Deleted Names */}
        <div className="editor-tabs">
          <button
            type="button"
            data-testid="admin-tab-controls"
            className={`editor-tab ${activeTab === 'controls' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('controls')}
          >
            <Settings size={13} strokeWidth={1.6} />
            {t.adminTabControls}
          </button>
          <button
            type="button"
            data-testid="admin-tab-delete"
            className={`editor-tab ${activeTab === 'delete' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('delete')}
          >
            <Trash2 size={13} strokeWidth={1.6} />
            {t.adminTabDelete} ({Object.keys(archive.people).length})
          </button>
          <button
            type="button"
            data-testid="admin-tab-deleted-names"
            className={`editor-tab ${activeTab === 'deleted' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('deleted')}
          >
            <History size={13} strokeWidth={1.6} />
            {t.adminTabDeletedNames} ({(archive.deletedPeople ?? []).length})
          </button>
        </div>

        <div className="admin-settings-body">
          {activeTab === 'controls' && (
            <>
              {/* Archive Identity */}
              <div className="subpanel-box">
                <span className="section-label private-label-row">
                  <Archive size={12} strokeWidth={1.6} className="brass-icon" />
                  {t.adminArchiveIdentityTitle}
                </span>
                <div className="field-row field-row--2">
                  <label className="field">
                    <span>{t.adminArchiveTitleLabel}</span>
                    <input
                      type="text"
                      data-testid="admin-archive-title-input"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{t.adminArchiveSubtitleLabel}</span>
                    <input
                      type="text"
                      data-testid="admin-archive-subtitle-input"
                      value={subtitleInput}
                      onChange={(e) => setSubtitleInput(e.target.value)}
                    />
                  </label>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    data-testid="admin-save-title-btn"
                    className="btn btn--secondary btn--sm"
                    onClick={handleSaveTitle}
                  >
                    {t.adminSaveArchiveMetaBtn}
                  </button>
                </div>
              </div>

              {/* Admin Identity & Number Config */}
              <div className="subpanel-box">
                <span className="section-label private-label-row">
                  <KeyRound size={12} strokeWidth={1.6} className="brass-icon" />
                  {t.adminSetupTitle}
                </span>
                <p className="empty-inline-note">{t.adminSettingsOwnerNote}</p>
                <div className="field-row field-row--admin">
                  <label className="field">
                    <span>{t.adminMobileLabel}</span>
                    <input
                      type="tel"
                      data-testid="admin-settings-mobile-input"
                      value={adminMobileInput}
                      onChange={(e) => setAdminMobileInput(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={handleSaveAdminNumber}
                  >
                    {t.setAsAdmin}
                  </button>
                </div>
              </div>

              {/* Software Governance & Security Controls */}
              <div className="subpanel-box" data-testid="admin-software-controls-panel">
                <span className="section-label private-label-row">
                  <ShieldCheck size={12} strokeWidth={1.6} className="brass-icon" />
                  {t.adminSoftwareControlsTitle}
                </span>

                <label className="admin-toggle-row">
                  <input
                    type="checkbox"
                    data-testid="admin-toggle-drm"
                    checked={drmEnabled}
                    onChange={(e) =>
                      onUpdateArchiveSettings({
                        ...settings,
                        drmEnabled: e.target.checked,
                      })
                    }
                  />
                  <div>
                    <strong>{t.adminDrmLabel}</strong>
                    <span>{t.adminDrmDesc}</span>
                  </div>
                </label>

                <label className="admin-toggle-row">
                  <input
                    type="checkbox"
                    data-testid="admin-toggle-member-submissions"
                    checked={allowMemberSubmissions}
                    onChange={(e) =>
                      onUpdateArchiveSettings({
                        ...settings,
                        allowMemberSubmissions: e.target.checked,
                      })
                    }
                  />
                  <div>
                    <strong>{t.adminMemberSubLabel}</strong>
                    <span>{t.adminMemberSubDesc}</span>
                  </div>
                </label>

                <label className="admin-toggle-row">
                  <input
                    type="checkbox"
                    data-testid="admin-toggle-guest-view"
                    checked={allowGuestView}
                    onChange={(e) =>
                      onUpdateArchiveSettings({
                        ...settings,
                        allowGuestView: e.target.checked,
                      })
                    }
                  />
                  <div>
                    <strong>{t.adminGuestViewLabel}</strong>
                    <span>{t.adminGuestViewDesc}</span>
                  </div>
                </label>

                <label className="field">
                  <span>{t.adminDefaultModeLabel}</span>
                  <select
                    data-testid="admin-default-view-mode"
                    value={defaultViewMode}
                    onChange={(e) =>
                      onUpdateArchiveSettings({
                        ...settings,
                        defaultViewMode: e.target.value as ViewMode,
                      })
                    }
                  >
                    <option value="progressive">{t.modeProgressive}</option>
                    <option value="lineage">{t.modeLineage}</option>
                    <option value="complete">{t.modeComplete}</option>
                  </select>
                </label>
              </div>

              {/* Optional Entry & Ambient Sound */}
              <div className="subpanel-box" data-testid="admin-entry-sound-panel">
                <span className="section-label private-label-row">
                  <Volume2 size={12} strokeWidth={1.6} className="brass-icon" />
                  {lang === 'ta' ? 'நுழைவு ஒலி (விருப்பம்)' : 'Entry Sound (Optional)'}
                </span>
                <p className="empty-inline-note">
                  {soundState.hasSound
                    ? lang === 'ta'
                      ? `தற்போதைய ஒலி: ${soundState.sourceLabel ?? 'Custom Sound'}`
                      : `Loaded: ${soundState.sourceLabel ?? 'Custom Sound'}`
                    : lang === 'ta'
                      ? 'ஒலிக்கோப்பு இல்லை — செயலி அமைதியாக இயங்கும். கீழே ஒலிக்கோப்பை பதிவேற்றலாம் அல்லது public/assets/audio/entry-sound.mp3 சேர்க்கலாம்.'
                      : 'No sound file loaded — app runs silently with zero errors. Upload an audio file below or place entry-sound.mp3 inside public/assets/audio/.'}
                </p>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <label className="btn btn--secondary btn--sm" style={{ cursor: 'pointer' }}>
                    {lang === 'ta' ? 'ஒலிக்கோப்பைத் தேர்ந்தெடு' : 'Choose Audio File'}
                    <input
                      type="file"
                      accept="audio/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setErrorMsg(null);
                        setStatusMsg(null);
                        const res = await setCustomEntrySoundFile(file);
                        if (res.ok) {
                          setStatusMsg(
                            lang === 'ta'
                              ? `நுழைவு ஒலி "${file.name}" சேமிக்கப்பட்டது.`
                              : `Entry sound "${file.name}" saved.`,
                          );
                        } else {
                          setErrorMsg(res.error ?? 'Failed to save audio.');
                        }
                      }}
                    />
                  </label>
                  {soundState.hasSound && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        clearCustomEntrySound();
                        setStatusMsg(
                          lang === 'ta'
                            ? 'விருப்ப நுழைவு ஒலி நீக்கப்பட்டது.'
                            : 'Custom entry sound removed.',
                        );
                      }}
                    >
                      {lang === 'ta' ? 'ஒலியை நீக்கு' : 'Remove Sound'}
                    </button>
                  )}
                </div>
              </div>

              {/* Designated Family Representatives Overview */}
              <div className="subpanel-box">
                <span className="section-label private-label-row">
                  <UserCheck size={12} strokeWidth={1.6} className="brass-icon" />
                  {t.adminRepresentativesTitle} ({representativeEntries.length})
                </span>
                {representativeEntries.length > 0 ? (
                  <div className="admin-delete-list">
                    {representativeEntries.map((repPerson) => (
                      <div key={repPerson.id} className="admin-delete-row">
                        <button
                          type="button"
                          className="admin-delete-row__person"
                          onClick={() => {
                            onSelectPerson(repPerson.id);
                            onClose();
                          }}
                        >
                          <PortraitThumb person={repPerson} size="sm" />
                          <div className="admin-delete-row__info">
                            <strong>{formatFullName(repPerson, lang)}</strong>
                            <span className="admin-delete-row__meta">
                              {repPerson.representativeName || 'Representative'} ·{' '}
                              {repPerson.representativeMobile}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => onRevokeRepresentative(repPerson.id)}
                        >
                          {t.adminRevokeRepBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty-inline-note">{t.adminNoRepresentatives}</p>
                )}
              </div>

              {/* Data & Vault Controls */}
              <div className="subpanel-box">
                <span className="section-label private-label-row">
                  <Download size={12} strokeWidth={1.6} className="brass-icon" />
                  {t.adminVaultOpsTitle}
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => void handleExportBackup()}
                  >
                    <Download size={13} strokeWidth={1.6} />
                    {t.adminExportBackupBtn}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'delete' && (
            <>
              {/* Pending User Deletion Requests */}
              {pendingDeleteRequests.length > 0 && (
                <div className="subpanel-box">
                  <span className="section-label">
                    {t.adminPendingDeletionRequests} ({pendingDeleteRequests.length})
                  </span>
                  <div className="admin-delete-list">
                    {pendingDeleteRequests.map((req) => {
                      const targetId = req.payload.targetPersonId;
                      const targetPerson = targetId ? archive.people[targetId] : undefined;
                      const eligibility = targetId
                        ? evaluatePersonDeletionEligibility(archive, targetId)
                        : {
                            allowed: false,
                            reasonCode: 'not-found' as const,
                            descendantCount: 0,
                            directChildrenCount: 0,
                          };

                      return (
                        <div key={req.id} className="admin-delete-row">
                          <div className="admin-delete-row__main">
                            <strong>{req.summary}</strong>
                            <span className="admin-delete-row__meta">
                              {t.submittedBy}: {req.submittedByName} ({req.submittedByMobile})
                            </span>
                            {!eligibility.allowed && (
                              <span className="admin-protection-msg">
                                <AlertTriangle size={11} strokeWidth={1.6} />
                                {eligibility.reasonCode === 'has-descendants'
                                  ? t.adminProtectedDescendants(eligibility.descendantCount)
                                  : t.adminProtectedBridge}
                              </span>
                            )}
                          </div>
                          <div className="admin-delete-row__actions">
                            <button
                              type="button"
                              className="btn btn--danger btn--sm"
                              disabled={!targetPerson}
                              onClick={() =>
                                targetPerson &&
                                setConfirmTarget({ person: targetPerson, submission: req })
                              }
                            >
                              <Check size={12} strokeWidth={1.8} />
                              {t.approveAndPublish}
                            </button>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={() => void onRejectSubmission(req)}
                            >
                              {t.rejectSubmission}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Searchable Member Deletion List (Admin can delete ANY node including connected descendants) */}
              <div className="subpanel-box admin-delete-panel" data-testid="admin-delete-panel">
                <div className="section-header-row">
                  <span className="section-label private-label-row">
                    <ShieldAlert size={12} strokeWidth={1.6} className="brass-icon" />
                    {t.adminSettingsDeleteSection}
                  </span>
                  <span className="admin-count-badge">{memberRows.length}</span>
                </div>
                <p className="empty-inline-note">{t.adminSettingsDeleteSub}</p>

                <div className="admin-settings-search-box">
                  <Search size={14} strokeWidth={1.5} className="brass-icon" />
                  <input
                    type="text"
                    data-testid="admin-settings-search"
                    value={searchQuery}
                    placeholder={t.adminSettingsSearchPlaceholder}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab' && !e.shiftKey) {
                        const panel = e.currentTarget.closest('[data-testid="admin-delete-panel"]');
                        const firstDeleteBtn = panel?.querySelector<HTMLButtonElement>(
                          '[data-testid^="admin-settings-delete-"]'
                        );
                        if (firstDeleteBtn) {
                          e.preventDefault();
                          firstDeleteBtn.focus();
                        }
                      }
                    }}
                  />
                </div>

                <div className="admin-delete-list">
                  {memberRows.length > 0 ? (
                    memberRows.map(({ person, eligibility }) => {
                      const fullName = formatFullName(person, lang);
                      const protectionMessage = !eligibility.allowed
                        ? eligibility.reasonCode === 'has-descendants'
                          ? t.adminProtectedDescendants(eligibility.descendantCount)
                          : t.adminProtectedBridge
                        : undefined;

                      return (
                        <div
                          key={person.id}
                          data-testid={`admin-delete-row-${person.id}`}
                          className={`admin-delete-row ${
                            eligibility.allowed ? 'is-leaf' : 'is-protected'
                          }`}
                        >
                          <button
                            type="button"
                            tabIndex={-1}
                            className="admin-delete-row__person"
                            onClick={() => {
                              onSelectPerson(person.id);
                              onClose();
                            }}
                          >
                            <PortraitThumb person={person} size="sm" />
                            <div className="admin-delete-row__info">
                              <strong>{fullName}</strong>
                              <span className="admin-delete-row__meta">
                                {formatLifespan(person, lang)}
                              </span>
                              {eligibility.allowed ? (
                                <span className="admin-leaf-pill">{t.adminLeafBadge}</span>
                              ) : (
                                <span
                                  className="admin-protection-msg"
                                  data-testid={`admin-settings-warning-${person.id}`}
                                >
                                  <AlertTriangle size={11} strokeWidth={1.6} />
                                  {protectionMessage}
                                </span>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            className="btn btn--sm btn--danger"
                            data-testid={`admin-settings-delete-${person.id}`}
                            title={protectionMessage ?? t.removePerson}
                            onClick={() => setConfirmTarget({ person })}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                const panel = e.currentTarget.closest(
                                  '[data-testid="admin-delete-panel"]'
                                );
                                const deleteBtns = Array.from(
                                  panel?.querySelectorAll<HTMLButtonElement>(
                                    '[data-testid^="admin-settings-delete-"]'
                                  ) ?? []
                                );
                                const idx = deleteBtns.indexOf(e.currentTarget);
                                if (idx !== -1) {
                                  const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
                                  if (nextIdx >= 0 && nextIdx < deleteBtns.length) {
                                    e.preventDefault();
                                    deleteBtns[nextIdx].focus();
                                  } else if (e.shiftKey && idx === 0) {
                                    const searchInput = panel?.querySelector<HTMLInputElement>(
                                      '[data-testid="admin-settings-search"]'
                                    );
                                    if (searchInput) {
                                      e.preventDefault();
                                      searchInput.focus();
                                    }
                                  }
                                }
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                setConfirmTarget({ person });
                              }
                            }}
                          >
                            <Trash2 size={13} strokeWidth={1.6} />
                            <span>{t.removePerson}</span>
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    <p className="empty-inline-note">{t.noSearchMatches(searchQuery)}</p>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'deleted' && (
            <div className="subpanel-box admin-delete-panel" data-testid="admin-deleted-names-panel">
              <div className="section-header-row">
                <span className="section-label private-label-row">
                  <History size={12} strokeWidth={1.6} className="brass-icon" />
                  {t.adminDeletedNamesTitle}
                </span>
                {(archive.deletedPeople ?? []).length > 0 && (
                  <button
                    type="button"
                    data-testid="admin-clear-deleted-log"
                    className="btn btn--ghost btn--sm"
                    onClick={onClearDeletedLog}
                  >
                    {t.adminClearDeletedLogBtn}
                  </button>
                )}
              </div>
              <p className="empty-inline-note">{t.adminDeletedNamesDesc}</p>

              {(archive.deletedPeople ?? []).length > 0 && (
                <div className="admin-settings-search-box">
                  <Search size={14} strokeWidth={1.5} className="brass-icon" />
                  <input
                    type="text"
                    data-testid="admin-deleted-names-search"
                    value={deletedSearchQuery}
                    placeholder={t.adminSettingsSearchPlaceholder}
                    onChange={(e) => setDeletedSearchQuery(e.target.value)}
                  />
                </div>
              )}

              <div className="admin-delete-list">
                {deletedEntries.length > 0 ? (
                  deletedEntries.map((rec, idx) => (
                    <div
                      key={`${rec.id}-${rec.deletedAt}-${idx}`}
                      data-testid={`admin-deleted-entry-${rec.id}`}
                      className="admin-delete-row"
                    >
                      <div className="admin-delete-row__main">
                        <strong>{formatDeletedPersonName(rec, lang)}</strong>
                        <span className="admin-delete-row__meta mono-num">
                          {formatDeletedLifespan(rec, lang)} · {t.adminDeletedOnLabel}:{' '}
                          {new Date(rec.deletedAt).toLocaleString()}
                          {rec.deletedByMobile ? ` · ${rec.deletedByMobile}` : ''}
                        </span>
                        {rec.hadConnectedDescendants && (rec.descendantCount ?? 0) > 0 && (
                          <span className="admin-protection-msg">
                            <AlertTriangle size={11} strokeWidth={1.6} />
                            {t.adminDeletedOverrideBadge(rec.descendantCount ?? 0)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="empty-inline-note" data-testid="admin-deleted-names-empty">
                    {t.adminDeletedNamesEmpty}
                  </p>
                )}
              </div>
            </div>
          )}

          {statusMsg && <p className="field-status">{statusMsg}</p>}
          {errorMsg && <p className="field-error">{errorMsg}</p>}
        </div>

        <div className="editor-modal__footer">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t.closeLabel}
          </button>
        </div>
      </div>

      {/* Explicit Admin Confirmation Modal before Permanent Removal */}
      {confirmTarget && (
        <div
          className="modal-backdrop modal-backdrop--nested"
          role="alertdialog"
          aria-modal="true"
          aria-label={t.adminConfirmDeleteTitle}
          data-testid="admin-confirm-delete-modal"
          onClick={() => !busyDelete && setConfirmTarget(null)}
        >
          <div className="compact-modal admin-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="editor-modal__header">
              <div className="private-label-row">
                <AlertTriangle size={16} strokeWidth={1.7} className="danger-icon" />
                <h3 className="editor-modal__title">{t.adminConfirmDeleteTitle}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={busyDelete}
                onClick={() => setConfirmTarget(null)}
                aria-label={t.closeLabel}
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <div className="compact-modal__body">
              <div className="admin-confirm-profile-card">
                <PortraitThumb person={confirmTarget.person} size="md" />
                <div>
                  <strong>{formatFullName(confirmTarget.person, lang)}</strong>
                  <div className="mono-num admin-delete-row__meta">
                    {formatLifespan(confirmTarget.person, lang)}
                  </div>
                  {(confirmParents.length > 0 || confirmSpouses.length > 0) && (
                    <div className="admin-delete-row__meta">
                      {confirmParents.length > 0 &&
                        `${t.parentsLabel}: ${confirmParents
                          .map((p) => formatFullName(p, lang))
                          .join(' & ')}`}
                      {confirmParents.length > 0 && confirmSpouses.length > 0 && ' · '}
                      {confirmSpouses.length > 0 &&
                        `${t.addSpouse.replace('Add ', '')}: ${confirmSpouses
                          .map((s) => formatFullName(s, lang))
                          .join(', ')}`}
                    </div>
                  )}
                </div>
              </div>

              {confirmEligibility && !confirmEligibility.allowed && (
                <p className="admin-protection-msg" data-testid="admin-confirm-override-warning">
                  <AlertTriangle size={12} strokeWidth={1.6} />
                  {confirmEligibility.reasonCode === 'has-descendants'
                    ? t.adminOverrideConnectedWarning(confirmEligibility.descendantCount)
                    : t.adminOverrideBridgeWarning}
                </p>
              )}

              <p className="field-error">
                {t.adminConfirmDeleteBody(formatFullName(confirmTarget.person, lang))}
              </p>

              <div className="editor-modal__footer">
                <button
                  type="button"
                  className="btn btn--ghost"
                  data-testid="admin-confirm-delete-cancel"
                  disabled={busyDelete}
                  onClick={() => setConfirmTarget(null)}
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  data-testid="admin-confirm-delete-execute"
                  disabled={busyDelete}
                  onClick={() => void handleExecuteConfirmedDelete()}
                >
                  <Trash2 size={13} strokeWidth={1.6} />
                  {t.adminPermanentDeleteBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
