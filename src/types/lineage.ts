export type ArchiveSchemaVersion = 2;

export type LanguageCode = 'en' | 'ta';

export type GenderCode = 'female' | 'male' | 'nonbinary' | 'unspecified';

export type UnionKind = 'marriage' | 'partnership' | 'other';

export type ViewMode = 'progressive' | 'lineage' | 'complete';

export type UserRole = 'admin' | 'representative' | 'member';

export interface UserSession {
  mobileE164: string;
  displayName: string;
  role: UserRole;
  verifiedAt: number;
}

export interface PhotoFraming {
  /** Normalized focal point X in [0, 1], default 0.5 */
  focalX: number;
  /** Normalized focal point Y in [0, 1], default 0.36 */
  focalY: number;
  /** Zoom multiplier >= 1.0, default 1.0 */
  zoom: number;
}

export interface PhotoReference {
  /** Key in IndexedDB media store */
  assetId: string;
  mimeType: string;
  width: number;
  height: number;
  framing: PhotoFraming;
}

export type LocalizedTextMap = Partial<Record<LanguageCode, string>>;

export interface PersonTranslations {
  name?: LocalizedTextMap;
  biography?: LocalizedTextMap;
  epitaph?: LocalizedTextMap;
  occupation?: LocalizedTextMap;
  birthPlace?: LocalizedTextMap;
  restingPlace?: LocalizedTextMap;
}

export interface Person {
  id: string;
  /** Single unified full name field */
  name: string;
  gender: GenderCode;
  birthYear?: number;
  birthDate?: string;
  birthPlace?: string;
  isLiving: boolean;
  deathYear?: number;
  deathDate?: string;
  restingPlace?: string;
  /** Occupation or calling — strictly hidden from main 3D view, visible in double-click modal */
  occupation?: string;
  epitaph?: string;
  biography?: string;
  /** Cached bilingual English/Tamil translations */
  translations?: PersonTranslations;
  photo?: PhotoReference;
  /** Ordered union IDs in which this person is a partner/spouse */
  unionIds: string[];
  /** Union ID of this person's parents (if recorded) */
  parentUnionId?: string;
  /** True when profile anchors an external/collateral family outside primary lineage */
  isExternalFamily?: boolean;
  /** Admin-designated Family Representative mobile E.164 for scoped approval in this branch (never grants delete rights) */
  representativeMobile?: string;
  /** Optional display label for the designated Family Representative */
  representativeName?: string;
  /** Mobile E.164 or admin mobile attributing who created this record */
  createdByMobile: string;
  updatedByMobile?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Union {
  id: string;
  /** 1 or 2 partner Person IDs */
  partnerIds: string[];
  kind: UnionKind;
  startYear?: number;
  endYear?: number;
  location?: string;
  notes?: string;
  translations?: {
    location?: LocalizedTextMap;
    notes?: LocalizedTextMap;
  };
  /** Ordered child Person IDs belonging to this union */
  childIds: string[];
  createdByMobile?: string;
}

export interface DeletedPersonRecord {
  id: string;
  name: string;
  translations?: PersonTranslations;
  gender: GenderCode;
  birthYear?: number;
  deathYear?: number;
  deletedAt: number;
  deletedByMobile?: string;
  hadConnectedDescendants?: boolean;
  descendantCount?: number;
}

export interface ArchiveGovernanceSettings {
  /** Master toggle for anti-screenshot / print / canvas-redaction DRM shield */
  drmEnabled?: boolean;
  /** Allow authenticated family members to submit new profiles/edits for review */
  allowMemberSubmissions?: boolean;
  /** Allow unauthenticated guests to browse the read-only tree */
  allowGuestView?: boolean;
  /** Default starting viewport mode on archive load */
  defaultViewMode?: ViewMode;
}

export interface FamilyArchive {
  version: ArchiveSchemaVersion;
  id: string;
  title: string;
  subtitle?: string;
  rootPersonId?: string;
  /** Administrator's verified mobile number controlling final confirmation */
  adminMobile: string;
  people: Record<string, Person>;
  unions: Record<string, Union>;
  deletedPeople?: DeletedPersonRecord[];
  settings?: ArchiveGovernanceSettings;
  updatedAt: number;
}

export interface PersonDraft {
  name: string;
  gender: GenderCode;
  birthYear?: number;
  birthDate?: string;
  birthPlace?: string;
  isLiving: boolean;
  deathYear?: number;
  deathDate?: string;
  restingPlace?: string;
  occupation?: string;
  epitaph?: string;
  biography?: string;
  translations?: PersonTranslations;
  photo?: PhotoReference;
  /** Private phone stored exclusively in private vault, hidden from public tree view */
  privatePhone?: string;
  isExternalFamily?: boolean;
  representativeMobile?: string;
  representativeName?: string;
}

export interface PrivatePhoneRecord {
  personId: string;
  phoneE164: string;
  ownerMobile: string;
  updatedAt: number;
}

export interface UnionDraft {
  kind: UnionKind;
  startYear?: number;
  endYear?: number;
  location?: string;
  notes?: string;
  translations?: {
    location?: LocalizedTextMap;
    notes?: LocalizedTextMap;
  };
}

export type SubmissionAction =
  | 'create-root'
  | 'update-person'
  | 'delete-person'
  | 'add-spouse'
  | 'add-child'
  | 'add-parents'
  | 'add-sibling'
  | 'link-spouse'
  | 'link-child'
  | 'link-parent'
  | 'link-sibling'
  | 'update-union'
  | 'upload-photo';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface SubmissionPayload {
  primaryDraft?: PersonDraft;
  secondParentDraft?: PersonDraft;
  unionDraft?: UnionDraft;
  photo?: PhotoReference;
  targetPersonId?: string;
  targetUnionId?: string;
  existingPersonId?: string;
  attachToUnionId?: string;
}

export interface PendingSubmission {
  id: string;
  archiveId: string;
  action: SubmissionAction;
  status: SubmissionStatus;
  submittedByMobile: string;
  submittedByName: string;
  submittedAt: number;
  reviewedAt?: number;
  reviewedByMobile?: string;
  reviewNote?: string;
  summary: string;
  payload: SubmissionPayload;
}

export interface LineageSets {
  ancestors: Set<string>;
  descendants: Set<string>;
  spouses: Set<string>;
  siblings: Set<string>;
  lineageUnions: Set<string>;
}

export interface VisibleSubgraph {
  visiblePersonIds: Set<string>;
  visibleUnionIds: Set<string>;
  hiddenAncestorCounts: Map<string, number>;
  hiddenDescendantCounts: Map<string, number>;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LayoutNode {
  personId: string;
  generation: number;
  flatX: number;
  position: Vec3;
  rotationY: number;
}

export interface LayoutUnion {
  unionId: string;
  generation: number;
  partnerIds: string[];
  childIds: string[];
  claspPosition: Vec3;
  stemAnchor: Vec3;
  partnerAnchors: Vec3[];
  childCurves: Array<{
    childId: string;
    points: [Vec3, Vec3, Vec3, Vec3];
  }>;
}

export interface LineageLayout {
  nodes: Record<string, LayoutNode>;
  unions: Record<string, LayoutUnion>;
  generations: number[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    center: Vec3;
    radius: number;
  };
}

export interface PortableArchiveBundle {
  format: 'atelier-lineage-bundle';
  version: 2;
  exportedAt: number;
  archive: FamilyArchive;
  /** Map of assetId -> data URL */
  embeddedMedia: Record<string, string>;
}
