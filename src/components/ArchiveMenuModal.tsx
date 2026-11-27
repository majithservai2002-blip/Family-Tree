import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Download, FilePlus2, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { APP_VERSION } from '../core/updateHooks';
import { isAdminSession } from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import {
  deleteSavedArchive,
  exportArchiveBundle,
  importArchiveBundle,
  listSavedArchives,
} from '../storage/archiveDb';
import type { FamilyArchive, LanguageCode, UserSession } from '../types/lineage';

interface ArchiveMenuModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  session: UserSession | null;
  onUpdateTitle: (title: string, subtitle?: string) => void;
  onCreateBlankArchive: () => void;
  onRestoreSampleArchive: () => void;
  onLoadTamilSampleArchive: () => void;
  onLoadArchive: (loaded: FamilyArchive) => void;
  onRequireAuth: () => void;
  onClose: () => void;
}

export const ArchiveMenuModal: React.FC<ArchiveMenuModalProps> = ({
  lang,
  archive,
  session,
  onUpdateTitle,
  onCreateBlankArchive,
  onRestoreSampleArchive,
  onLoadTamilSampleArchive,
  onLoadArchive,
  onRequireAuth,
  onClose,
}) => {
  const t = getTranslations(lang);
  const isAdmin = isAdminSession(session);
  const [title, setTitle] = useState(archive.title);
  const [subtitle, setSubtitle] = useState(archive.subtitle ?? '');
  const [savedList, setSavedList] = useState<FamilyArchive[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void listSavedArchives().then(setSavedList);
  }, [archive.id, archive.updatedAt]);

  const handleSaveTitle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      onRequireAuth();
      return;
    }
    if (!title.trim()) return;
    onUpdateTitle(title.trim(), subtitle.trim() || undefined);
    setStatusMsg(lang === 'ta' ? 'ஆவணத் தலைப்பு புதுப்பிக்கப்பட்டது.' : 'Archive title updated.');
  };

  const handleExport = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const bundle = await exportArchiveBundle(archive);
      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = archive.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      a.href = url;
      a.download = `${slug || 'family-archive'}.heirloom.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg(
        lang === 'ta'
          ? 'உயர்தரப் படங்களுடன் ஆவணம் ஏற்றுமதி செய்யப்பட்டது.'
          : 'Portable archive exported with embedded high-resolution portraits.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    if (!isAdmin) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const imported = await importArchiveBundle(text);
      onLoadArchive(imported);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not import archive file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (!isAdmin) {
      onRequireAuth();
      return;
    }
    await deleteSavedArchive(id);
    setSavedList(await listSavedArchives());
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.vaultTitle}
    >
      <div className="compact-modal archive-modal" onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal__header">
          <div>
            <span className="eyebrow">{t.vaultEyebrow}</span>
            <h2 className="editor-modal__title">{t.vaultTitle}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="compact-modal__body">
          {isAdmin && (
            <form onSubmit={handleSaveTitle} className="subpanel-box">
              <span className="section-label">{t.chronicleTitleSection}</span>
              <div className="field-row field-row--1">
                <label className="field">
                  <span>{t.archiveNameLabel}</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>{t.archiveSubtitleLabel}</span>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                  />
                </label>
              </div>
              <div className="inline-end-row">
                <button type="submit" className="btn btn--secondary btn--sm">
                  {t.saveTitle}
                </button>
              </div>
            </form>
          )}

          <div className="archive-actions-grid">
            <button
              type="button"
              className="archive-action-tile"
              disabled={busy}
              onClick={() => void handleExport()}
            >
              <Download size={16} strokeWidth={1.5} />
              <div>
                <strong>{t.exportPortableTitle}</strong>
                <span>{t.exportPortableSub}</span>
              </div>
            </button>

            <button
              type="button"
              className="archive-action-tile"
              disabled={busy}
              onClick={() => {
                if (!isAdmin) return onRequireAuth();
                importRef.current?.click();
              }}
            >
              <Upload size={16} strokeWidth={1.5} />
              <div>
                <strong>{t.importPortableTitle}</strong>
                <span>{t.importPortableSub}</span>
              </div>
            </button>

            <button
              type="button"
              className="archive-action-tile"
              onClick={() => {
                onLoadTamilSampleArchive();
                onClose();
              }}
            >
              <Sparkles size={16} strokeWidth={1.5} />
              <div>
                <strong>{t.loadTamilSampleTitle}</strong>
                <span>{t.loadTamilSampleSub}</span>
              </div>
            </button>

            <button
              type="button"
              className="archive-action-tile"
              onClick={() => {
                onRestoreSampleArchive();
                onClose();
              }}
            >
              <RotateCcw size={16} strokeWidth={1.5} />
              <div>
                <strong>{t.loadSampleTitle}</strong>
                <span>{t.loadSampleSub}</span>
              </div>
            </button>

            <button
              type="button"
              className="archive-action-tile archive-action-tile--full"
              onClick={() => {
                onCreateBlankArchive();
                onClose();
              }}
            >
              <FilePlus2 size={16} strokeWidth={1.5} />
              <div>
                <strong>{t.startEmptyTitle}</strong>
                <span>{t.startEmptySub}</span>
              </div>
            </button>
          </div>

          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              void handleImport(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {savedList.length > 0 && (
            <div className="subpanel-box">
              <span className="section-label">{t.localVaultSection}</span>
              <div className="saved-archives-list">
                {savedList.map((item) => {
                  const isCurrent = item.id === archive.id;
                  const count = Object.keys(item.people).length;
                  return (
                    <div
                      key={item.id}
                      className={`saved-archive-row ${isCurrent ? 'is-current' : ''}`}
                    >
                      <button
                        type="button"
                        className="saved-archive-row__select"
                        onClick={() => {
                          if (!isCurrent) {
                            onLoadArchive(item);
                            onClose();
                          }
                        }}
                      >
                        <BookOpen size={14} strokeWidth={1.5} />
                        <div>
                          <strong>{item.title}</strong>
                          <span>{t.profilesCount(count)}</span>
                        </div>
                      </button>
                      {!isCurrent && isAdmin && (
                        <button
                          type="button"
                          className="icon-btn icon-btn--subtle"
                          title={t.removePerson}
                          onClick={() => void handleDeleteSaved(item.id)}
                        >
                          <Trash2 size={13} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="subpanel-box">
            <span className="section-label">
              {t.hybridStatusSection} · v{APP_VERSION}
            </span>
            <p className="empty-inline-note">{t.hybridStatusDesc}</p>
          </div>

          {statusMsg && <p className="field-status">{statusMsg}</p>}
          {errorMsg && <p className="field-error">{errorMsg}</p>}
        </div>
      </div>
    </div>
  );
};
