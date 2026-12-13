import React from 'react';
import { Check } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import type { GenderCode, LanguageCode } from '../types/lineage';

interface GenderTickBoxProps {
  lang: LanguageCode;
  value: GenderCode;
  onChange: (next: GenderCode) => void;
  compact?: boolean;
  disabled?: boolean;
  testIdPrefix?: string;
}

export const GenderTickBox: React.FC<GenderTickBoxProps> = ({
  lang,
  value,
  onChange,
  compact = false,
  disabled = false,
  testIdPrefix = 'gender-tick',
}) => {
  const t = getTranslations(lang);
  const options: Array<{ code: Exclude<GenderCode, 'unspecified'>; label: string }> = [
    { code: 'male', label: t.genderMale },
    { code: 'female', label: t.genderFemale },
    { code: 'nonbinary', label: t.genderNonbinary },
  ];

  return (
    <div
      className={`gender-tick-group ${compact ? 'gender-tick-group--compact' : ''}`}
      role="group"
      aria-label={t.genderLabel}
    >
      {options.map((opt) => {
        const checked = value === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            role="checkbox"
            aria-checked={checked}
            disabled={disabled}
            data-testid={`${testIdPrefix}-${opt.code}`}
            className={`gender-tick-item ${checked ? 'is-checked' : ''}`}
            onClick={() => onChange(checked ? 'unspecified' : opt.code)}
          >
            <span className="gender-tick-box" aria-hidden="true">
              {checked && <Check size={11} strokeWidth={2.8} />}
            </span>
            <span className="gender-tick-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
