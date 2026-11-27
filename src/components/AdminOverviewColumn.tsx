import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { formatFullName, formatLifespan } from '../engine/lineageGraph';
import { isAdminSession } from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import type { FamilyArchive, LanguageCode, UserSession } from '../types/lineage';
import { PortraitThumb } from './PortraitThumb';

interface AdminOverviewColumnProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  session: UserSession | null;
  focusedPersonId?: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectPerson: (personId: string) => void;
  onAddRoot: () => void;
  onAddChildForFocused: () => void;
  onEditPerson: (personId: string) => void;
  onOpenAdminSettings: () => void;
}

export const AdminOverviewColumn: React.FC<AdminOverviewColumnProps> = ({
  lang,
  archive,
  session,
  focusedPersonId,
  collapsed,
  onToggleCollapse,
  onSelectPerson,
  onAddRoot,
  onAddChildForFocused,
  onEditPerson,
  onOpenAdminSettings,
}) => {
  const t = getTranslations(lang);
  const [filter, setFilter] = useState('');

  const entries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return Object.values(archive.people)
      .filter((person) => {
        if (!q) return true;
        const enName = (person.translations?.name?.en ?? person.name).toLowerCase();
        const taName = (person.translations?.name?.ta ?? person.name).toLowerCase();
        const mobile = (person.createdByMobile ?? '').toLowerCase();
        return enName.includes(q) || taName.includes(q) || mobile.includes(q);
      })
      .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999));
  }, [archive.people, filter]);

  if (!isAdminSession(session)) {
    return null;
  }

  if (collapsed) {
    return (
      <button
        type="button"
        className="admin-column-collapsed-pill"
        data-testid="admin-column-toggle"
        onClick={onToggleCollapse}
        title={t.adminColumnExpand}
      >
        <ShieldCheck size={14} strokeWidth={1.6} className="brass-icon" />
        <span>{t.adminColumnTitle}</span>
        <ChevronRight size={14} strokeWidth={1.6} />
      </button>
    );
  }

  return (
    <aside
      className="admin-overview-column"
      data-testid="admin-overview-column"
      aria-label={t.adminColumnTitle}
    >
      <div className="admin-overview-column__header">
        <div className="admin-overview-column__title-group">
          <span className="eyebrow private-label-row">
            <ShieldCheck size={11} strokeWidth={1.7} className="brass-icon" />
            {t.adminColumnEyebrow}
          </span>
          <div className="admin-overview-column__heading-row">
            <h2>{t.adminColumnTitle}</h2>
            <span className="admin-count-badge">{Object.keys(archive.people).length}</span>
          </div>
        </div>
        <div className="admin-overview-column__header-actions">
          <button
            type="button"
            className="icon-btn"
            data-testid="open-admin-settings-column-btn"
            onClick={onOpenAdminSettings}
            title={t.adminSettingsTitle}
            aria-label={t.adminSettingsTitle}
          >
            <Settings size={15} strokeWidth={1.6} className="brass-icon" />
          </button>
          <button
            type="button"
            className="icon-btn"
            data-testid="admin-column-toggle"
            onClick={onToggleCollapse}
            title={t.adminColumnCollapse}
            aria-label={t.adminColumnCollapse}
          >
            <ChevronLeft size={15} strokeWidth={1.6} />
          </button>
        </div>
      </div>

      <div className="admin-overview-column__toolbar">
        <div className="admin-overview-column__search">
          <Search size={12} strokeWidth={1.6} className="brass-icon" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
          />
        </div>
        <button
          type="button"
          className="btn btn--brass btn--sm"
          data-testid="admin-overview-add"
          onClick={focusedPersonId ? onAddChildForFocused : onAddRoot}
          title={focusedPersonId ? t.addChild : t.addFoundingPerson}
        >
          <Plus size={12} strokeWidth={1.8} />
          <span>{t.addEntryLabel}</span>
        </button>
      </div>

      <div className="admin-overview-column__rows">
        {entries.map((person) => {
          const isFocused = person.id === focusedPersonId;
          return (
            <div
              key={person.id}
              data-testid={`admin-row-${person.id}`}
              className={`admin-ledger-row ${isFocused ? 'is-focused' : ''}`}
            >
              <button
                type="button"
                className="admin-ledger-row__select"
                onClick={() => onSelectPerson(person.id)}
              >
                <PortraitThumb person={person} size="xs" />
                <div className="admin-ledger-row__meta">
                  <strong>{formatFullName(person, lang)}</strong>
                  <span>{formatLifespan(person, lang)}</span>
                </div>
              </button>

              <div className="admin-ledger-row__actions">
                <button
                  type="button"
                  className="admin-action-btn"
                  data-testid={`admin-edit-${person.id}`}
                  onClick={() => onEditPerson(person.id)}
                  title={t.editProfile}
                  aria-label={`${t.editProfile} ${formatFullName(person, lang)}`}
                >
                  <Pencil size={12} strokeWidth={1.6} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
