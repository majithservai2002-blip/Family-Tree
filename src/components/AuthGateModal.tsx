import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  KeyRound,
  MessageCircle,
  Pencil,
  Phone,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import {
  getConfiguredAdminMobile,
  getLoginTitle,
  requestMobileOtp,
  setConfiguredAdminMobile,
  setLoginTitle,
  verifyMobileOtp,
} from '../services/authService';
import type { LanguageCode, UserSession } from '../types/lineage';

interface AuthGateModalProps {
  lang: LanguageCode;
  currentSession: UserSession | null;
  notice?: string;
  onAuthenticated: (session: UserSession) => void;
  onAdminMobileChanged: (nextAdminMobile: string) => void;
  onOpenAdminSettings?: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  lang,
  currentSession,
  notice,
  onAuthenticated,
  onAdminMobileChanged,
  onOpenAdminSettings,
  onSignOut,
  onClose,
}) => {
  const t = getTranslations(lang);
  const [loginTitle, setLoginTitleState] = useState(() => getLoginTitle());
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(loginTitle);

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [mobileInput, setMobileInput] = useState(currentSession?.mobileE164 ?? '');
  const [otpInput, setOtpInput] = useState('');
  const [previewCode, setPreviewCode] = useState<string | undefined>(undefined);
  const [whatsappUrl, setWhatsappUrl] = useState<string | undefined>(undefined);
  const [adminMobileInput, setAdminMobileInput] = useState(() => getConfiguredAdminMobile());
  const [showAdminConfig, setShowAdminConfig] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSaveTitle = () => {
    const saved = setLoginTitle(titleDraft);
    setLoginTitleState(saved);
    setTitleDraft(saved);
    setEditingTitle(false);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await requestMobileOtp(mobileInput);
      setMobileInput(res.mobileE164);
      setPreviewCode(res.previewCode);
      setWhatsappUrl(res.whatsappUrl);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send WhatsApp OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await verifyMobileOtp({
        mobileRaw: mobileInput,
        code: otpInput,
      });
      onAuthenticated(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAdminNumber = () => {
    setError(null);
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
      setError(err instanceof Error ? err.message : 'Invalid mobile number.');
    }
  };

  const adminMobile = getConfiguredAdminMobile();

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={loginTitle}
    >
      <div className="compact-modal" onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal__header">
          <div className="login-title-header">
            <span className="eyebrow">{t.mobileAuthEyebrow}</span>
            {editingTitle ? (
              <div className="login-title-edit-row">
                <input
                  type="text"
                  data-testid="login-title-input"
                  className="login-title-input"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveTitle();
                    } else if (e.key === 'Escape') {
                      setTitleDraft(loginTitle);
                      setEditingTitle(false);
                    }
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  data-testid="save-login-title-btn"
                  className="admin-action-btn"
                  onClick={handleSaveTitle}
                  title={t.saveTitle}
                >
                  <Check size={13} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="admin-action-btn"
                  onClick={() => {
                    setTitleDraft(loginTitle);
                    setEditingTitle(false);
                  }}
                  title={t.cancel}
                >
                  <X size={13} strokeWidth={1.8} />
                </button>
              </div>
            ) : (
              <div className="login-title-display-row">
                <h2 className="editor-modal__title" data-testid="login-modal-title">
                  {loginTitle}
                </h2>
                <button
                  type="button"
                  data-testid="edit-login-title-btn"
                  className="admin-action-btn"
                  onClick={() => {
                    setTitleDraft(loginTitle);
                    setEditingTitle(true);
                  }}
                  title={t.editProfile}
                  aria-label="Edit login title"
                >
                  <Pencil size={12} strokeWidth={1.6} />
                </button>
              </div>
            )}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="compact-modal__body">
          {notice && <p className="field-status">{notice}</p>}
          <p className="auth-subtitle">{t.mobileAuthSubtitle}</p>

          {currentSession && (
            <div className="subpanel-box auth-current-box">
              <div className="auth-current-row">
                <div>
                  <span className="eyebrow">
                    {currentSession.role === 'admin' ? t.roleAdmin : t.roleMember}
                  </span>
                  <div className="auth-current-name">{currentSession.displayName}</div>
                  <div className="mono-num auth-current-phone">{currentSession.mobileE164}</div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                >
                  {t.signOut}
                </button>
              </div>
            </div>
          )}

          {step === 'phone' ? (
            <form onSubmit={(e) => void handleSendOtp(e)} className="compact-form-stack">
              <label className="field">
                <span>{t.mobileNumberLabel}</span>
                <input
                  type="tel"
                  data-testid="auth-mobile-input"
                  value={mobileInput}
                  placeholder={t.mobilePlaceholder}
                  onChange={(e) => setMobileInput(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="auth-hint-strip">
                <MessageCircle size={14} strokeWidth={1.5} className="brass-icon" />
                <span>{t.otpGatewayNote}</span>
              </div>

              <div className="auth-hint-strip">
                <ShieldCheck size={14} strokeWidth={1.5} className="brass-icon" />
                <span>
                  {t.quickAdminHint} <strong className="mono-num">{adminMobile}</strong>
                </span>
                <button
                  type="button"
                  className="text-action-btn"
                  onClick={() => setMobileInput(adminMobile)}
                >
                  {lang === 'ta' ? 'நிரப்பு' : 'Use Admin'}
                </button>
              </div>

              <div className="editor-modal__footer editor-modal__footer--inline">
                {currentSession?.role === 'admin' ? (
                  <div className="confirm-delete-row">
                    {onOpenAdminSettings && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        data-testid="auth-open-admin-settings-btn"
                        onClick={() => {
                          onClose();
                          onOpenAdminSettings();
                        }}
                      >
                        <Settings size={13} strokeWidth={1.5} className="brass-icon" />
                        {t.adminSettingsTitle}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setShowAdminConfig((prev) => !prev)}
                    >
                      <KeyRound size={13} strokeWidth={1.5} />
                      {t.adminSetupTitle}
                    </button>
                  </div>
                ) : (
                  <span />
                )}
                <button type="submit" className="btn btn--brass" disabled={busy}>
                  <Phone size={14} strokeWidth={1.5} />
                  {t.sendOtp}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifyOtp(e)} className="compact-form-stack">
              {previewCode && (
                <div className="otp-preview-box mono-num">
                  <span>{t.localOtpNotice(previewCode)}</span>
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="whatsapp-dispatch-link"
                    >
                      <ExternalLink size={12} strokeWidth={1.6} />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              )}

              <label className="field">
                <span>{t.otpCodeLabel}</span>
                <input
                  type="text"
                  data-testid="auth-otp-input"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  placeholder="000000"
                  onChange={(e) => setOtpInput(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="editor-modal__footer editor-modal__footer--inline">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    setStep('phone');
                    setOtpInput('');
                    setError(null);
                  }}
                >
                  {t.changeNumber}
                </button>
                <button type="submit" className="btn btn--brass" disabled={busy}>
                  {t.verifySignIn}
                </button>
              </div>
            </form>
          )}

          {showAdminConfig && currentSession?.role === 'admin' && (
            <div className="subpanel-box">
              <span className="section-label">{t.adminSetupTitle}</span>
              <div className="field-row field-row--admin">
                <label className="field">
                  <span>{t.adminMobileLabel}</span>
                  <input
                    type="tel"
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
          )}

          {statusMsg && <p className="field-status">{statusMsg}</p>}
          {error && <p className="field-error">{error}</p>}
        </div>
      </div>
    </div>
  );
};
