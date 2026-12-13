import type { LanguageCode } from '../types/lineage';

export interface DateChronologyInput {
  birthYear?: number;
  birthDate?: string;
  isLiving: boolean;
  deathYear?: number;
  deathDate?: string;
}

export interface DateChronologyResult {
  valid: boolean;
  code?: 'passing-before-birth' | 'negative-year';
  errorMessage?: string;
  resolvedBirthYear?: number;
  resolvedDeathYear?: number;
}

const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const TAMIL_MONTHS = [
  'ஜனவரி',
  'பிப்ரவரி',
  'மார்ச்',
  'ஏப்ரல்',
  'மே',
  'ஜூன்',
  'ஜூலை',
  'ஆகஸ்ட்',
  'செப்டம்பர்',
  'அக்டோபர்',
  'நவம்பர்',
  'டிசம்பர்',
] as const;

/**
 * Enforces a strict DD-MM-YYYY numeric mask from any user input.
 * Non-digit characters are stripped and hyphens are inserted automatically.
 */
export function formatDateMaskInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

/**
 * Renders a DD-MM-YYYY (or DD/MM/YYYY) date string with the full localized month name
 * (e.g., "19-09-1949" -> "19 September 1949" in EN or "19 செப்டம்பர் 1949" in TA).
 */
export function formatLocalizedFullDate(
  raw: string | undefined,
  lang: LanguageCode = 'en',
): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const monthName = lang === 'ta' ? TAMIL_MONTHS[month - 1] : ENGLISH_MONTHS[month - 1];
      return `${day} ${monthName} ${year}`;
    }
  }
  return trimmed;
}

function extractYearFromDateString(raw?: string): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const match = trimmed.match(/\b(1\d{3}|2\d{3})\b/);
  if (!match) return undefined;
  const yr = Number(match[1]);
  return Number.isFinite(yr) ? yr : undefined;
}

/**
 * Parses full calendar dates that include day + month + year (returns UTC epoch ms),
 * avoiding bare year-only strings so numeric-year vs full-date mixes don't falsely collide.
 */
function parseFullCalendarTimestamp(raw?: string): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /^\d{1,4}$/.test(trimmed)) return undefined;
  if (!/[a-zA-Z]/.test(trimmed) && !/[/-]/.test(trimmed)) return undefined;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const ms = Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isFinite(ms) ? ms : undefined;
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const ms = Date.UTC(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
    return Number.isFinite(ms) ? ms : undefined;
  }

  const normalized = `${trimmed} UTC`;
  const parsed = Date.parse(normalized);
  if (Number.isFinite(parsed)) return parsed;

  const direct = Date.parse(trimmed);
  return Number.isFinite(direct) ? direct : undefined;
}

function isValidNumber(n: number | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/**
 * Validates that Passing Year / Passing Date are chronologically >= Birth Year / Birth Date.
 * Living members or drafts with empty Passing fields always pass validation.
 */
export function validateBirthPassingChronology(
  input: DateChronologyInput,
  lang: LanguageCode = 'en',
): DateChronologyResult {
  const birthTextYear = extractYearFromDateString(input.birthDate);
  const deathTextYear = extractYearFromDateString(input.deathDate);

  const resolvedBirthYear = isValidNumber(input.birthYear) ? input.birthYear : birthTextYear;
  const resolvedDeathYear = isValidNumber(input.deathYear) ? input.deathYear : deathTextYear;

  if (isValidNumber(input.birthYear) && input.birthYear <= 0) {
    return {
      valid: false,
      code: 'negative-year',
      errorMessage:
        lang === 'ta'
          ? 'சரியான பிறப்பு ஆண்டை உள்ளிடவும்.'
          : 'Please enter a valid positive Birth Year.',
    };
  }

  if (input.isLiving) {
    return {
      valid: true,
      resolvedBirthYear,
      resolvedDeathYear: undefined,
    };
  }

  if (isValidNumber(input.deathYear) && input.deathYear <= 0) {
    return {
      valid: false,
      code: 'negative-year',
      errorMessage:
        lang === 'ta'
          ? 'சரியான மறைவு ஆண்டை உள்ளிடவும்.'
          : 'Please enter a valid positive Passing Year.',
    };
  }

  const effectiveDeathYears = [
    isValidNumber(input.deathYear) ? input.deathYear : undefined,
    deathTextYear,
  ].filter((y): y is number => y !== undefined);

  const effectiveBirthYears = [
    isValidNumber(input.birthYear) ? input.birthYear : undefined,
    birthTextYear,
  ].filter((y): y is number => y !== undefined);

  if (effectiveDeathYears.length === 0) {
    return { valid: true, resolvedBirthYear, resolvedDeathYear: undefined };
  }

  for (const dYr of effectiveDeathYears) {
    for (const bYr of effectiveBirthYears) {
      if (dYr < bYr) {
        return {
          valid: false,
          code: 'passing-before-birth',
          resolvedBirthYear: bYr,
          resolvedDeathYear: dYr,
          errorMessage:
            lang === 'ta'
              ? `மறைவு ஆண்டு (${dYr}) பிறப்பு ஆண்டை (${bYr}) விடக் குறைவாக இருக்கக் கூடாது.`
              : `Passing year (${dYr}) cannot be earlier than Birth year (${bYr}).`,
        };
      }
    }
  }

  const birthFullMs = parseFullCalendarTimestamp(input.birthDate);
  const deathFullMs = parseFullCalendarTimestamp(input.deathDate);
  if (birthFullMs !== undefined && deathFullMs !== undefined && deathFullMs < birthFullMs) {
    return {
      valid: false,
      code: 'passing-before-birth',
      resolvedBirthYear,
      resolvedDeathYear,
      errorMessage:
        lang === 'ta'
          ? 'மறைவு தேதி பிறப்பு தேதியை விட முன்னதாக இருக்கக் கூடாது.'
          : 'Passing date cannot be earlier than Birth date.',
    };
  }

  return {
    valid: true,
    resolvedBirthYear,
    resolvedDeathYear,
  };
}
