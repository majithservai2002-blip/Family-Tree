import type {
  FamilyArchive,
  LanguageCode,
  PendingSubmission,
  Person,
  PersonTranslations,
} from '../types/lineage';

export const APP_VERSION = '2.1.0';
export const CURRENT_SCHEMA_VERSION = 2;

export interface SyncTransport {
  readonly id: string;
  readonly label: string;
  publishApprovedArchive: (archive: FamilyArchive) => Promise<void>;
  fetchRemoteArchive: (archiveId: string) => Promise<FamilyArchive | undefined>;
  submitPendingChange: (submission: PendingSubmission) => Promise<void>;
  fetchPendingSubmissions: (archiveId: string) => Promise<PendingSubmission[]>;
  resolvePendingSubmission: (submission: PendingSubmission) => Promise<void>;
}

export interface SmsAuthProvider {
  readonly providerName: string;
  sendOtp: (
    mobileE164: string,
  ) => Promise<{ deliveredVia: 'sms-gateway' | 'local-sandbox'; previewCode?: string; referenceId?: string }>;
  verifyOtp: (mobileE164: string, code: string) => Promise<boolean>;
}

export interface TranslationProvider {
  readonly id: string;
  translate: (text: string, from: LanguageCode, to: LanguageCode) => Promise<string>;
}

export type NotificationEventKind =
  | 'otp-dispatched'
  | 'submission-queued'
  | 'submission-approved'
  | 'submission-rejected'
  | 'software-update-available';

export interface LineageNotificationEvent {
  id: string;
  kind: NotificationEventKind;
  recipientMobile?: string;
  title: string;
  body: string;
  timestamp: number;
  metadata?: Record<string, string>;
}

export interface NotificationProtocolAdapter {
  readonly protocolId: string;
  readonly label: string;
  sendNotification: (event: LineageNotificationEvent) => Promise<void>;
  subscribe?: (handler: (event: LineageNotificationEvent) => void) => () => void;
}

export interface UpdateManifest {
  latestVersion: string;
  releaseNotes?: string;
  updateAvailable: boolean;
}

export interface LineageLifecycleHooks {
  onBeforeSubmission?: (submission: PendingSubmission) => PendingSubmission;
  onAfterArchiveCommit?: (archive: FamilyArchive) => void;
  onCheckSoftwareUpdate?: () => Promise<UpdateManifest>;
}

let activeSyncTransport: SyncTransport | null = null;
let activeSmsProvider: SmsAuthProvider | null = null;
let activeTranslationProvider: TranslationProvider | null = null;
const notificationProtocols = new Map<string, NotificationProtocolAdapter>();
const notificationListeners = new Set<(event: LineageNotificationEvent) => void>();
const lifecycleHooks: LineageLifecycleHooks = {};

/**
 * Built-in extension points allowing future cloud backends, SMS gateways,
 * translation engines, notification protocols, and OTA update checks to attach cleanly.
 */
export function registerSyncTransport(transport: SyncTransport): void {
  activeSyncTransport = transport;
}

export function getSyncTransport(): SyncTransport | null {
  return activeSyncTransport;
}

export function registerSmsAuthProvider(provider: SmsAuthProvider): void {
  activeSmsProvider = provider;
}

export function getSmsAuthProvider(): SmsAuthProvider | null {
  return activeSmsProvider;
}

export function registerTranslationProvider(provider: TranslationProvider): void {
  activeTranslationProvider = provider;
}

export function getTranslationProvider(): TranslationProvider | null {
  return activeTranslationProvider;
}

export function registerNotificationProtocol(adapter: NotificationProtocolAdapter): () => void {
  notificationProtocols.set(adapter.protocolId, adapter);
  return () => {
    notificationProtocols.delete(adapter.protocolId);
  };
}

export function subscribeNotificationEvents(
  listener: (event: LineageNotificationEvent) => void,
): () => void {
  notificationListeners.add(listener);
  return () => {
    notificationListeners.delete(listener);
  };
}

export async function dispatchNotificationEvent(
  event: Omit<LineageNotificationEvent, 'id' | 'timestamp'>,
): Promise<void> {
  const fullEvent: LineageNotificationEvent = {
    ...event,
    id: `notif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };

  for (const listener of notificationListeners) {
    try {
      listener(fullEvent);
    } catch {
      // Isolate listener errors
    }
  }

  const deliveries = Array.from(notificationProtocols.values()).map((adapter) =>
    adapter.sendNotification(fullEvent).catch(() => undefined),
  );
  await Promise.all(deliveries);
}

export function getRegisteredNotificationProtocols(): NotificationProtocolAdapter[] {
  return Array.from(notificationProtocols.values());
}

export function configureLifecycleHooks(hooks: Partial<LineageLifecycleHooks>): void {
  Object.assign(lifecycleHooks, hooks);
}

export function getLifecycleHooks(): LineageLifecycleHooks {
  return lifecycleHooks;
}

export async function checkForSoftwareUpdates(): Promise<UpdateManifest> {
  if (lifecycleHooks.onCheckSoftwareUpdate) {
    return lifecycleHooks.onCheckSoftwareUpdate();
  }
  return {
    latestVersion: APP_VERSION,
    updateAvailable: false,
  };
}

/**
 * Forward-compatible schema migrator (upgrades v1 multi-field name records to v2 unified `name`).
 */
export function migrateArchiveSchema(
  raw: Record<string, unknown>,
  defaultAdminMobile = '+919840000001',
): FamilyArchive {
  const version = Number(raw.version ?? 1);
  const rawPeople = (raw.people ?? {}) as Record<string, Record<string, unknown>>;
  const rawUnions = (raw.unions ?? {}) as Record<string, Record<string, unknown>>;

  const migratedPeople: Record<string, Person> = {};
  for (const [id, p] of Object.entries(rawPeople)) {
    const unifiedName =
      typeof p.name === 'string' && p.name.trim()
        ? p.name.trim()
        : [p.firstName, p.middleName, p.lastName]
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .join(' ')
            .trim() || 'Unnamed Individual';

    migratedPeople[id] = {
      id,
      name: unifiedName,
      gender: (p.gender as Person['gender']) ?? 'unspecified',
      birthYear: typeof p.birthYear === 'number' ? p.birthYear : undefined,
      birthDate: typeof p.birthDate === 'string' ? p.birthDate : undefined,
      birthPlace: typeof p.birthPlace === 'string' ? p.birthPlace : undefined,
      isLiving: typeof p.isLiving === 'boolean' ? p.isLiving : true,
      deathYear: typeof p.deathYear === 'number' ? p.deathYear : undefined,
      deathDate: typeof p.deathDate === 'string' ? p.deathDate : undefined,
      restingPlace: typeof p.restingPlace === 'string' ? p.restingPlace : undefined,
      occupation: typeof p.occupation === 'string' ? p.occupation : undefined,
      epitaph: typeof p.epitaph === 'string' ? p.epitaph : undefined,
      biography: typeof p.biography === 'string' ? p.biography : undefined,
      translations: p.translations as PersonTranslations | undefined,
      photo: p.photo as Person['photo'],
      unionIds: Array.isArray(p.unionIds) ? (p.unionIds as string[]) : [],
      parentUnionId: typeof p.parentUnionId === 'string' ? p.parentUnionId : undefined,
      createdByMobile:
        typeof p.createdByMobile === 'string' ? p.createdByMobile : defaultAdminMobile,
      updatedByMobile:
        typeof p.updatedByMobile === 'string' ? p.updatedByMobile : undefined,
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
    };
  }

  const migratedUnions: FamilyArchive['unions'] = {};
  for (const [id, u] of Object.entries(rawUnions)) {
    migratedUnions[id] = {
      id,
      partnerIds: Array.isArray(u.partnerIds) ? (u.partnerIds as string[]) : [],
      kind: (u.kind as FamilyArchive['unions'][string]['kind']) ?? 'marriage',
      startYear: typeof u.startYear === 'number' ? u.startYear : undefined,
      endYear: typeof u.endYear === 'number' ? u.endYear : undefined,
      location: typeof u.location === 'string' ? u.location : undefined,
      notes: typeof u.notes === 'string' ? u.notes : undefined,
      childIds: Array.isArray(u.childIds) ? (u.childIds as string[]) : [],
      createdByMobile:
        typeof u.createdByMobile === 'string' ? u.createdByMobile : defaultAdminMobile,
    };
  }

  return {
    version: version >= 2 ? 2 : CURRENT_SCHEMA_VERSION,
    id: typeof raw.id === 'string' ? raw.id : `archive_${Date.now().toString(36)}`,
    title: typeof raw.title === 'string' ? raw.title : 'Family Heirloom Archive',
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : undefined,
    rootPersonId: typeof raw.rootPersonId === 'string' ? raw.rootPersonId : undefined,
    adminMobile:
      typeof raw.adminMobile === 'string' && raw.adminMobile.trim()
        ? raw.adminMobile
        : defaultAdminMobile,
    people: migratedPeople,
    unions: migratedUnions,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}
