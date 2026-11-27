import React, { useEffect, useState } from 'react';
import { Check, Edit3, Lock, Settings, X, XCircle } from 'lucide-react';
import {
  evaluatePersonDeletionEligibility,
  formatFullName,
  formatLifespan,
} from '../engine/lineageGraph';
import {
  canApproveSubmissionForArchive,
  canApproveSubmissions,
  canWithdrawPendingSubmission,
  getPersonalOwnedPersonIds,
  isRepresentativeSession,
} from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import { getMediaObjectUrl } from '../storage/archiveDb';
import type {
  FamilyArchive,
  LanguageCode,
  PendingSubmission,
  UserSession,
} from '../types/lineage';
import { PortraitThumb } from './PortraitThumb';
import { ProtectedPortraitCanvas } from './ProtectedPortraitCanvas';

interface ReviewQueueModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  session: UserSession;
  submissions: PendingSubmission[];
  onApprove: (submission: PendingSubmission) => void;
  onReject: (submission: PendingSubmission) => void;
  onWithdraw: (submission: PendingSubmission) => void;
  onNavigatePerson: (personId: string) => void;
  onEditPerson: (personId: string) => void;
  onOpenAdminSettings?: () => void;
  onClose: () => void;
}

const SubmissionPhotoPreview: React.FC<{ assetId?: string }> = ({ assetId }) => {
  const [media, setMedia] = useState<{ id: string; url: string } | null>(null);

  useEffect(() => {
    let active = true;
    if (!assetId) return;
    void getMediaObjectUrl(assetId).then((url) => {
      if (active && url) setMedia({ id: assetId, url });
    });
    return () => {
      active = false;
    };
  }, [assetId]);

  const url = assetId && media?.id === assetId ? media.url : undefined;
  if (!url) return null;
  return (
    <ProtectedPortraitCanvas
      src={url}
      alt="Submitted portrait"
      className="submission-thumb-img"
      fit="cover"
    />
  );
};

export const ReviewQueueModal: React.FC<ReviewQueueModalProps> = ({
  lang,
  archive,
  session,
  submissions,
  onApprove,
  onReject,
  onWithdraw,
  onNavigatePerson,
  onEditPerson,
  onOpenAdminSettings,
  onClose,
}) => {
  const t = getTranslations(lang);
  const isAdmin = canApproveSubmissions(session);
  const isRep = isRepresentativeSession(session, archive);
  const hasApprovalRole = isAdmin || isRep;
  const [tab, setTab] = useState<'pending' | 'mine' | 'authored'>(
    hasApprovalRole ? 'pending' : 'mine',
  );

  const pendingList = isAdmin
    ? submissions.filter((s) => s.status === 'pending')
    : isRep
      ? submissions.filter((s) => canApproveSubmissionForArchive(session, archive, s))
      : [];
  const myList = submissions.filter((s) => s.submittedByMobile === session.mobileE164);
  const personalOwnedIds = getPersonalOwnedPersonIds(archive, session);
  const displayed = tab === 'pending' ? pendingList : myList;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.reviewQueueTitle}
    >
      <div className="directory-modal" onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal__header">
          <div>
            <span className="eyebrow">{t.reviewQueueEyebrow}</span>
            <h2 className="editor-modal__title">{t.reviewQueueTitle}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="editor-tabs">
          {hasApprovalRole && (
            <button
              type="button"
              data-testid="review-tab-approvals"
              className={`editor-tab ${tab === 'pending' ? 'is-active' : ''}`}
              onClick={() => setTab('pending')}
            >
              {(isAdmin ? t.adminReviewTab : t.branchApprovalsTab)} ({pendingList.length})
            </button>
          )}
          <button
            type="button"
            className={`editor-tab ${tab === 'mine' ? 'is-active' : ''}`}
            onClick={() => setTab('mine')}
          >
            {t.mySubmissionsTab} ({myList.length})
          </button>
          <button
            type="button"
            className={`editor-tab ${tab === 'authored' ? 'is-active' : ''}`}
            onClick={() => setTab('authored')}
          >
            {t.personalEntriesSection} ({personalOwnedIds.length})
          </button>
        </div>

        <div className="directory-modal__list">
          {!isAdmin && isRep && tab === 'pending' && (
            <p className="field-status rep-policy-note" data-testid="rep-no-delete-policy">
              {t.repNoDeletePolicyNote}
            </p>
          )}
          {tab === 'authored' ? (
            personalOwnedIds.length > 0 ? (
              personalOwnedIds.map((pid) => {
                const person = archive.people[pid];
                if (!person) return null;
                return (
                  <div key={pid} className="directory-item">
                    <PortraitThumb person={person} size="sm" />
                    <button
                      type="button"
                      className="directory-item__main directory-item__link"
                      onClick={() => {
                        onNavigatePerson(pid);
                        onClose();
                      }}
                    >
                      <strong>{formatFullName(person, lang)}</strong>
                      <span>{formatLifespan(person, lang)}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => {
                        onClose();
                        onEditPerson(pid);
                      }}
                    >
                      <Edit3 size={13} strokeWidth={1.5} />
                      {t.editProfile}
                    </button>
                  </div>
                );
              })
            ) : (
              <p className="empty-inline-note empty-directory">{t.noPersonalEntries}</p>
            )
          ) : displayed.length > 0 ? (
            displayed.map((item) => {
              const photoAssetId =
                item.payload.photo?.assetId ?? item.payload.primaryDraft?.photo?.assetId;
              const statusText =
                item.status === 'pending'
                  ? t.statusPending
                  : item.status === 'approved'
                    ? t.statusApproved
                    : t.statusRejected;
              const canWithdraw = canWithdrawPendingSubmission(session, item);

              return (
                <div key={item.id} className="submission-card">
                  <div className="submission-card__top">
                    <SubmissionPhotoPreview assetId={photoAssetId} />
                    <div className="submission-card__body">
                      <span className={`status-badge status-badge--${item.status}`}>
                        {statusText}
                      </span>
                      <strong className="submission-card__summary">{item.summary}</strong>
                      <span className="submission-card__meta">
                        {t.submittedBy}: {item.submittedByName} (
                        <span className="mono-num">{item.submittedByMobile}</span>) ·{' '}
                        {new Date(item.submittedAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="submission-card__actions">
                    {item.status === 'pending' &&
                      (item.action === 'delete-person' ? (
                        isAdmin ? (
                          <>
                            {(() => {
                              const elig = item.payload.targetPersonId
                                ? evaluatePersonDeletionEligibility(archive, item.payload.targetPersonId)
                                : { allowed: false, reasonCode: 'not-found' as const, descendantCount: 0 };
                              return !elig.allowed ? (
                                <span className="admin-protection-msg">
                                  <Lock size={11} strokeWidth={1.6} />
                                  {elig.reasonCode === 'has-descendants'
                                    ? t.adminProtectedDescendants(elig.descendantCount)
                                    : t.adminProtectedBridge}
                                </span>
                              ) : null;
                            })()}
                            {onOpenAdminSettings && (
                              <button
                                type="button"
                                className="btn btn--brass btn--sm"
                                onClick={() => {
                                  onClose();
                                  onOpenAdminSettings();
                                }}
                              >
                                <Settings size={13} strokeWidth={1.6} />
                                {t.adminSettingsTitle}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm btn--danger-text"
                              onClick={() => onReject(item)}
                            >
                              <XCircle size={13} strokeWidth={1.6} />
                              {t.rejectSubmission}
                            </button>
                          </>
                        ) : null
                      ) : canApproveSubmissionForArchive(session, archive, item) ? (
                        <>
                          <button
                            type="button"
                            data-testid={`review-approve-${item.id}`}
                            className="btn btn--brass btn--sm"
                            onClick={() => onApprove(item)}
                          >
                            <Check size={13} strokeWidth={1.7} />
                            {t.approveAndPublish}
                          </button>
                          <button
                            type="button"
                            data-testid={`review-reject-${item.id}`}
                            className="btn btn--ghost btn--sm btn--danger-text"
                            onClick={() => onReject(item)}
                          >
                            <XCircle size={13} strokeWidth={1.6} />
                            {t.rejectSubmission}
                          </button>
                        </>
                      ) : null)}

                    {canWithdraw && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => onWithdraw(item)}
                      >
                        <XCircle size={13} strokeWidth={1.5} />
                        {t.withdrawMySubmission}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <p className="empty-inline-note empty-directory">{t.noPendingSubmissions}</p>
          )}
        </div>
      </div>
    </div>
  );
};
