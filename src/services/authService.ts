import { dispatchNotificationEvent, getSmsAuthProvider } from '../core/updateHooks';
import { DEFAULT_ADMIN_MOBILE } from '../engine/lineageGraph';
import type { UserRole, UserSession } from '../types/lineage';

const SESSION_KEY = 'atelier_lineage_user_session_v2';
const ADMIN_MOBILE_KEY = 'atelier_lineage_admin_mobile_v2';
const LOGIN_TITLE_KEY = 'atelier_lineage_login_title_v1';
export const DEFAULT_LOGIN_TITLE = 'Project AD: Family Tree';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 20 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;

interface PendingOtpChallenge {
  mobileE164: string;
  codeHash: string;
  expiresAt: number;
  sentAt: number;
  attempts: number;
}

const otpChallenges = new Map<string, PendingOtpChallenge>();
let memorySession: UserSession | null = null;
let memoryAdminMobile = DEFAULT_ADMIN_MOBILE;

function safeLocalStorageGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Fallback safely
  }
}

function safeLocalStorageRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    // Fallback safely
  }
}

async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(value);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `plain:${value}`;
}

export function normalizeMobileE164(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) {
    throw new Error('Enter a valid mobile number (8–15 digits).');
  }
  if (trimmed.startsWith('+')) {
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  return `+${digits}`;
}

export function getConfiguredAdminMobile(): string {
  const stored = safeLocalStorageGet(ADMIN_MOBILE_KEY);
  return stored || memoryAdminMobile;
}

export function getLoginTitle(): string {
  const stored = safeLocalStorageGet(LOGIN_TITLE_KEY);
  return stored?.trim() || DEFAULT_LOGIN_TITLE;
}

export function setLoginTitle(title: string): string {
  const clean = title.trim() || DEFAULT_LOGIN_TITLE;
  safeLocalStorageSet(LOGIN_TITLE_KEY, clean);
  return clean;
}

export function setConfiguredAdminMobile(mobileRaw: string): string {
  const normalized = normalizeMobileE164(mobileRaw);
  memoryAdminMobile = normalized;
  safeLocalStorageSet(ADMIN_MOBILE_KEY, normalized);
  return normalized;
}

export function loadActiveSession(): UserSession | null {
  const raw = safeLocalStorageGet(SESSION_KEY);
  if (!raw) return memorySession;
  try {
    const parsed = JSON.parse(raw) as UserSession;
    if (parsed && parsed.mobileE164 && parsed.role) {
      const role: UserRole =
        parsed.mobileE164 === getConfiguredAdminMobile() ? 'admin' : 'member';
      return { ...parsed, role };
    }
  } catch {
    // Ignore malformed session
  }
  return null;
}

export function signOutSession(): void {
  memorySession = null;
  safeLocalStorageRemove(SESSION_KEY);
}

/**
 * Automated 6-digit WhatsApp OTP dispatch.
 * Uses registered SmsAuthProvider hook or VITE_WHATSAPP_OTP_ENDPOINT / VITE_SMS_OTP_ENDPOINT if configured,
 * otherwise runs a secure local SHA-256 WhatsApp OTP sandbox with a direct wa.me dispatch link.
 */
export async function requestMobileOtp(mobileRaw: string): Promise<{
  mobileE164: string;
  deliveredVia: 'whatsapp-gateway' | 'local-sandbox';
  previewCode?: string;
  whatsappUrl?: string;
  providerName: string;
}> {
  const mobileE164 = normalizeMobileE164(mobileRaw);

  const existing = otpChallenges.get(mobileE164);
  if (existing && Date.now() - existing.sentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - existing.sentAt)) / 1000);
    throw new Error(`Please wait ${waitSec}s before requesting another OTP.`);
  }

  const customProvider = getSmsAuthProvider();
  if (customProvider) {
    const res = await customProvider.sendOtp(mobileE164);
    await dispatchNotificationEvent({
      kind: 'otp-dispatched',
      recipientMobile: mobileE164,
      title: 'WhatsApp OTP Dispatched',
      body: `6-digit verification code sent via ${customProvider.providerName}`,
    });
    return {
      mobileE164,
      deliveredVia: 'whatsapp-gateway',
      previewCode: res.previewCode,
      providerName: customProvider.providerName,
    };
  }

  const endpoint = (import.meta.env.VITE_WHATSAPP_OTP_ENDPOINT ??
    import.meta.env.VITE_SMS_OTP_ENDPOINT) as string | undefined;
  if (endpoint) {
    const res = await fetch(`${endpoint.replace(/\/$/, '')}/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobileE164, channel: 'whatsapp' }),
    });
    if (!res.ok) {
      throw new Error('WhatsApp OTP gateway rejected the request.');
    }
    await dispatchNotificationEvent({
      kind: 'otp-dispatched',
      recipientMobile: mobileE164,
      title: 'WhatsApp OTP Dispatched',
      body: '6-digit verification OTP sent to your WhatsApp.',
    });
    return {
      mobileE164,
      deliveredVia: 'whatsapp-gateway',
      providerName: 'WhatsApp Cloud OTP',
    };
  }

  const array = new Uint32Array(1);
  let randomNum: number;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(array);
    randomNum = 100000 + (array[0] % 900000);
  } else {
    randomNum = Math.floor(100000 + Math.random() * 900000);
  }
  const code = String(randomNum);
  const codeHash = await sha256Hex(`${mobileE164}:${code}`);

  otpChallenges.set(mobileE164, {
    mobileE164,
    codeHash,
    expiresAt: Date.now() + OTP_TTL_MS,
    sentAt: Date.now(),
    attempts: 0,
  });

  const waDigits = mobileE164.replace(/\D/g, '');
  const waMsg = encodeURIComponent(
    `${getLoginTitle()} verification code: ${code}. Valid for 5 minutes.`,
  );
  const whatsappUrl = `https://wa.me/${waDigits}?text=${waMsg}`;

  await dispatchNotificationEvent({
    kind: 'otp-dispatched',
    recipientMobile: mobileE164,
    title: 'WhatsApp OTP Issued',
    body: `6-digit WhatsApp verification OTP generated for ${mobileE164}.`,
  });

  return {
    mobileE164,
    deliveredVia: 'local-sandbox',
    previewCode: code,
    whatsappUrl,
    providerName: 'WhatsApp OTP Relay',
  };
}

export async function verifyMobileOtp(params: {
  mobileRaw: string;
  code: string;
  displayName?: string;
}): Promise<UserSession> {
  const mobileE164 = normalizeMobileE164(params.mobileRaw);
  const role: UserRole =
    mobileE164 === getConfiguredAdminMobile() ? 'admin' : 'member';
  const trimmedName =
    params.displayName?.trim() ||
    (role === 'admin' ? 'Administrator' : `Member (${mobileE164.slice(-4)})`);
  const cleanCode = params.code.trim();
  if (!cleanCode) {
    throw new Error('Please enter the 6-digit verification code.');
  }

  const customProvider = getSmsAuthProvider();
  if (customProvider) {
    const ok = await customProvider.verifyOtp(mobileE164, cleanCode);
    if (!ok) throw new Error('Invalid verification code.');
  } else {
    const endpoint = import.meta.env.VITE_SMS_OTP_ENDPOINT as string | undefined;
    if (endpoint) {
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileE164, code: cleanCode }),
      });
      if (!res.ok) throw new Error('Invalid or expired SMS verification code.');
    } else {
      const challenge = otpChallenges.get(mobileE164);
      if (!challenge || Date.now() > challenge.expiresAt) {
        throw new Error('Verification code expired. Please request a new code.');
      }
      challenge.attempts += 1;
      if (challenge.attempts > MAX_VERIFY_ATTEMPTS) {
        otpChallenges.delete(mobileE164);
        throw new Error('Too many invalid attempts. Request a fresh OTP code.');
      }
      const attemptHash = await sha256Hex(`${mobileE164}:${cleanCode}`);
      if (challenge.codeHash !== attemptHash) {
        throw new Error('Verification code does not match.');
      }
      otpChallenges.delete(mobileE164);
    }
  }

  const session: UserSession = {
    mobileE164,
    displayName: trimmedName,
    role,
    verifiedAt: Date.now(),
  };

  memorySession = session;
  safeLocalStorageSet(SESSION_KEY, JSON.stringify(session));
  return session;
}
