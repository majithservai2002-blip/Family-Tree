import type { LanguageCode } from '../types/lineage';

export interface TranslationStrings {
  appEyebrow: string;
  loadingArchive: string;
  profilesCount: (count: number) => string;
  tiersCount: (count: number) => string;
  modeProgressive: string;
  modeLineage: string;
  modeComplete: string;
  indexSearch: string;
  frameTree: string;
  addFoundingPerson: string;
  zoomIn: string;
  zoomOut: string;
  resetCenter: string;
  joystickLabel: string;
  zoomWheelLabel: string;
  cameraModeOverview: (tiltDeg: number, azimDeg: number) => string;
  cameraModeBranch: string;
  searchFatherLabel: string;
  searchFatherPlaceholder: string;
  searchIndividualLabel: string;
  fatherMetaLabel: (fatherName: string) => string;
  matchedGenDepth: (depth: 1 | 2 | 3, ancestorName: string) => string;
  deleteUnionLabel: string;
  threeGenSearchBadge: string;
  unfurlAll: string;
  focusWindow: string;
  cameraHint: string;
  // Auth & RBAC
  signIn: string;
  signOut: string;
  guestReadOnly: string;
  roleAdmin: string;
  roleMember: string;
  mobileAuthTitle: string;
  mobileAuthEyebrow: string;
  mobileAuthSubtitle: string;
  yourNameLabel: string;
  yourNamePlaceholder: string;
  mobileNumberLabel: string;
  mobilePlaceholder: string;
  sendOtp: string;
  otpCodeLabel: string;
  verifySignIn: string;
  changeNumber: string;
  localOtpNotice: (code: string) => string;
  adminSetupTitle: string;
  adminMobileLabel: string;
  setAsAdmin: string;
  openAdminSettingsBtn: string;
  adminSettingsEyebrow: string;
  adminSettingsTitle: string;
  adminSettingsOwnerNote: string;
  adminSettingsDeleteSection: string;
  adminSettingsDeleteSub: string;
  adminSettingsSearchPlaceholder: string;
  adminLeafBadge: string;
  adminProtectedDescendants: (count: number) => string;
  adminProtectedBridge: string;
  adminConfirmDeleteTitle: string;
  adminConfirmDeleteBody: (name: string) => string;
  adminPermanentDeleteBtn: string;
  adminPendingDeletionRequests: string;
  editOnlyAuthorizedHint: string;
  privateContactLabel: string;
  quickAdminHint: string;
  authRequiredNotice: string;
  submittedForApprovalToast: string;
  // Approval Queue
  pendingQueueBtn: (count: number) => string;
  reviewQueueTitle: string;
  reviewQueueEyebrow: string;
  noPendingSubmissions: string;
  submittedBy: string;
  approveAndPublish: string;
  rejectSubmission: string;
  withdrawMySubmission: string;
  statusPending: string;
  statusApproved: string;
  statusRejected: string;
  mySubmissionsTab: string;
  adminReviewTab: string;
  // Dossier & Profile Modal
  dossierTitle: string;
  openFullProfile: string;
  doubleClickHint: string;
  revealAncestors: (count: number) => string;
  revealDescendants: (count: number) => string;
  foldDescendants: string;
  vitalChronicle: string;
  bornLabel: string;
  birthplaceLabel: string;
  passedLabel: string;
  restingLabel: string;
  occupationLabel: string;
  biographicalNotes: string;
  parentsLabel: string;
  addParents: string;
  addSecondParent: string;
  noParentsNote: string;
  unionsDescendantsLabel: string;
  addSpouse: string;
  soloBranch: string;
  addCoParent: string;
  childrenCount: (count: number) => string;
  addChild: string;
  noChildrenNote: string;
  noUnionsNote: string;
  siblingsLabel: string;
  addSibling: string;
  noSiblingsNote: string;
  editProfile: string;
  submitEdit: string;
  removePerson: string;
  requestDeleteOwn: string;
  confirmRemove: string;
  cancel: string;
  adminOnlyDeleteHint: string;
  ownEntryBadge: string;
  adminColumnEyebrow: string;
  adminColumnTitle: string;
  adminColumnCollapse: string;
  adminColumnExpand: string;
  addEntryLabel: string;
  readOnlyAuthorHint: string;
  // Profile Modal Tabs (Double-Click)
  profileModalEyebrow: string;
  tabOverviewCalling: string;
  tabConnections: string;
  tabEditPhoto: string;
  closeLabel: string;
  uploadPhoto: string;
  changePhoto: string;
  inspectPortrait: string;
  // Editor Modal
  registryEyebrow: string;
  titleRoot: string;
  titleEdit: (name: string) => string;
  titleAddSpouse: (name: string) => string;
  titleAddChild: (name: string) => string;
  titleAddParents: (name: string) => string;
  titleAddSecondParent: (name: string) => string;
  titleAddSibling: (name: string) => string;
  createNewProfile: string;
  linkExistingProfile: string;
  archivalPortrait: string;
  dropPortraitHint: string;
  replacePhoto: string;
  uploadPortrait: string;
  resetLabel: string;
  cropZoom: string;
  dragSubjectHint: string;
  unifiedNameLabel: string;
  unifiedNamePlaceholder: string;
  nameEnglishLabel: string;
  nameEnglishPlaceholder: string;
  nameTamilLabel: string;
  nameTamilPlaceholder: string;
  genderLabel: string;
  genderUnspecified: string;
  genderFemale: string;
  genderMale: string;
  genderNonbinary: string;
  occupationFieldLabel: string;
  occupationEnglishLabel: string;
  occupationTamilLabel: string;
  occupationPlaceholder: string;
  occupationTamilPlaceholder: string;
  occupationHiddenNote: string;
  birthYearLabel: string;
  birthDateLabel: string;
  birthPlaceLabel: string;
  birthPlaceEnglishLabel: string;
  birthPlaceTamilLabel: string;
  currentlyLiving: string;
  passingYearLabel: string;
  passingDateLabel: string;
  restingPlaceLabel: string;
  restingPlaceEnglishLabel: string;
  restingPlaceTamilLabel: string;
  epitaphLabel: string;
  epitaphEnglishLabel: string;
  epitaphTamilLabel: string;
  epitaphPlaceholder: string;
  biographyLabel: string;
  biographyEnglishLabel: string;
  biographyTamilLabel: string;
  biographyPlaceholder: string;
  biographyTamilPlaceholder: string;
  autoTranslatePair: string;
  translatingFieldsLabel: string;
  includeSecondParent: string;
  secondParentNameLabel: string;
  unionLocationEnglishLabel: string;
  unionLocationTamilLabel: string;
  unionRecordLabel: string;
  unionTypeLabel: string;
  unionMarriage: string;
  unionPartnership: string;
  unionOther: string;
  unionYearLabel: string;
  unionEndedLabel: string;
  unionLocationLabel: string;
  unionNotesLabel: string;
  searchExistingLabel: string;
  noEligibleCandidates: string;
  saveChanges: string;
  submitForAdminApproval: string;
  addToArchive: string;
  linkIndividual: string;
  // Empty Stage
  emptyEyebrow: string;
  emptyHeading: string;
  emptyBody: string;
  exploreSample: string;
  exploreTamilSample: string;
  importBundle: string;
  // Directory & Archive Vault
  searchPlaceholder: string;
  noSearchMatches: (q: string) => string;
  otpGatewayNote: string;
  privatePhoneLabel: string;
  privatePhonePlaceholder: string;
  privatePhoneHint: string;
  personalEntriesSection: string;
  noPersonalEntries: string;
  translatingLabel: string;
  clearFocus: string;
  vaultEyebrow: string;
  vaultTitle: string;
  chronicleTitleSection: string;
  archiveNameLabel: string;
  archiveSubtitleLabel: string;
  saveTitle: string;
  exportPortableTitle: string;
  exportPortableSub: string;
  importPortableTitle: string;
  importPortableSub: string;
  startEmptyTitle: string;
  startEmptySub: string;
  loadSampleTitle: string;
  loadSampleSub: string;
  loadTamilSampleTitle: string;
  loadTamilSampleSub: string;
  localVaultSection: string;
  hybridStatusSection: string;
  hybridStatusDesc: string;
  // Hierarchical Representative & Protection & Tamil-first Input
  roleRepresentative: string;
  repDesignationTitle: string;
  repDesignationHint: string;
  repExternalBranchLabel: string;
  repMobileLabel: string;
  repMobilePlaceholder: string;
  repNameLabel: string;
  repNamePlaceholder: string;
  repBadgeLabel: (name: string) => string;
  branchApprovalsTab: string;
  repNoDeletePolicyNote: string;
  scriptWhitelistNotice: string;
  spacebarCommitHint: string;
  tamilPrimaryBadge: string;
  drmShieldTitle: string;
  drmShieldSubtitle: string;
  drmResumeBtn: string;
  drmPrintBlockedMsg: string;
  // Admin Override Delete, Software Controls & Deleted Names Registry
  adminTabControls: string;
  adminTabDelete: string;
  adminTabDeletedNames: string;
  adminOverrideConnectedWarning: (count: number) => string;
  adminOverrideBridgeWarning: string;
  adminSoftwareControlsTitle: string;
  adminArchiveIdentityTitle: string;
  adminArchiveTitleLabel: string;
  adminArchiveSubtitleLabel: string;
  adminSaveArchiveMetaBtn: string;
  adminDrmLabel: string;
  adminDrmDesc: string;
  adminMemberSubLabel: string;
  adminMemberSubDesc: string;
  adminGuestViewLabel: string;
  adminGuestViewDesc: string;
  adminDefaultModeLabel: string;
  adminRepresentativesTitle: string;
  adminNoRepresentatives: string;
  adminRevokeRepBtn: string;
  adminVaultOpsTitle: string;
  adminExportBackupBtn: string;
  adminDeletedNamesTitle: string;
  adminDeletedNamesDesc: string;
  adminDeletedNamesEmpty: string;
  adminClearDeletedLogBtn: string;
  adminDeletedOnLabel: string;
  adminDeletedOverrideBadge: (count: number) => string;
  submissionsLockedByAdmin: string;
  guestRestrictedTitle: string;
  guestRestrictedSubtitle: string;
}

const EN: TranslationStrings = {
  appEyebrow: 'Heirloom Lineage',
  loadingArchive: 'Loading Archive…',
  profilesCount: (n) => `${n} ${n === 1 ? 'profile' : 'profiles'}`,
  tiersCount: (n) => `${n} ${n === 1 ? 'tier' : 'tiers'} shown`,
  modeProgressive: 'Focused Reveal',
  modeLineage: 'Direct Lineage',
  modeComplete: 'Complete Tree',
  indexSearch: 'Index',
  frameTree: 'Frame Tree',
  addFoundingPerson: 'Add Founding Person',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
  resetCenter: 'Reset & Center',
  joystickLabel: 'Pan Joystick',
  zoomWheelLabel: 'Zoom Wheel',
  cameraModeOverview: (tiltDeg, azimDeg) =>
    Math.abs(Math.abs(tiltDeg) - 12) <= 2 && Math.abs(azimDeg) <= 2
      ? '12° 3D Overview · ±45° Orbit'
      : `${tiltDeg}° Pitch · ${azimDeg}° Yaw (±45°)`,
  cameraModeBranch: 'Zoomed Branch · Pan Only',
  searchIndividualLabel: "Individual's Name / Detail",
  searchFatherLabel: "Father's Name (3 Generations)",
  searchFatherPlaceholder: 'Father, grandfather, or great-grandfather…',
  fatherMetaLabel: (name) => `Father: ${name}`,
  matchedGenDepth: (depth, name) =>
    depth === 1
      ? `Gen 1 Father: ${name}`
      : depth === 2
        ? `Gen 2 Grandfather: ${name}`
        : `Gen 3 Great-Grandfather: ${name}`,
  deleteUnionLabel: 'Remove Union Link',
  threeGenSearchBadge: '3-Gen Paternal Search',
  unfurlAll: 'Unfurl All',
  focusWindow: 'Focus Window',
  cameraHint:
    'Portrait: 1st 45% · 2nd 76% · 3rd chronicle · Empty space steps back zoom (76%→45%→Overview) · Manual pan preserves view',

  signIn: 'Mobile Sign In',
  signOut: 'Sign Out',
  guestReadOnly: 'Guest (Read-Only)',
  roleAdmin: 'Administrator',
  roleMember: 'Family Member',
  mobileAuthTitle: 'Project AD: Family Tree',
  mobileAuthEyebrow: 'WhatsApp Mobile Authentication',
  mobileAuthSubtitle:
    'Enter only your mobile number to receive a 6-digit verification OTP directly on WhatsApp. Only the Administrator has unrestricted lineage edit and delete rights.',
  yourNameLabel: 'Your Name *',
  yourNamePlaceholder: 'e.g. Clara Vance-Moreau',
  mobileNumberLabel: 'Mobile Number *',
  mobilePlaceholder: '+91 98400 00001',
  sendOtp: 'Send 6-Digit WhatsApp OTP',
  otpCodeLabel: '6-Digit WhatsApp OTP *',
  verifySignIn: 'Verify & Sign In',
  changeNumber: 'Change Number',
  localOtpNotice: (code) =>
    `WhatsApp 6-digit OTP dispatched: ${code}`,
  otpGatewayNote:
    'Submitting your mobile number triggers an automated 6-digit OTP directly to your WhatsApp (no password required).',
  privatePhoneLabel: 'Private Phone Number',
  privatePhonePlaceholder: 'e.g. +91 98400 12345 (stored privately)',
  privatePhoneHint:
    'Strictly private to this individual & Administrator — hidden from the public tree view and other members.',
  personalEntriesSection: 'Your Authored Tree Records',
  noPersonalEntries: 'No confirmed records authored under your mobile number yet.',
  translatingLabel: 'Translating chronicle…',
  clearFocus: 'Show All Uniformly',
  adminSetupTitle: 'Administrator Mobile Registry',
  adminMobileLabel: 'Designated Administrator Mobile',
  setAsAdmin: 'Update Admin Number',
  quickAdminHint: 'Configured Admin number:',
  authRequiredNotice: 'Please sign in with your mobile number to submit updates or photos.',
  submittedForApprovalToast:
    'Submitted to Administrator confirmation queue. It will publish locally & online once confirmed.',

  pendingQueueBtn: (count) => `Review (${count})`,
  reviewQueueTitle: 'Submission Confirmation Queue',
  reviewQueueEyebrow: 'Strict Admin Gating',
  noPendingSubmissions: 'No pending family submissions awaiting confirmation.',
  submittedBy: 'Submitted by',
  approveAndPublish: 'Confirm & Publish',
  rejectSubmission: 'Decline',
  withdrawMySubmission: 'Delete My Submission',
  statusPending: 'Awaiting Confirmation',
  statusApproved: 'Confirmed & Published',
  statusRejected: 'Declined',
  mySubmissionsTab: 'My Submissions',
  adminReviewTab: 'Pending Approvals',

  dossierTitle: 'Archival Dossier',
  openFullProfile: 'Profile & Calling',
  doubleClickHint: 'Click zoomed 3D portrait to open full profile & calling',
  revealAncestors: (n) => `Reveal Ancestors (${n})`,
  revealDescendants: (n) => `Reveal Descendants (${n})`,
  foldDescendants: 'Fold Descendants',
  vitalChronicle: 'Vital Chronicle',
  bornLabel: 'Born',
  birthplaceLabel: 'Birthplace',
  passedLabel: 'Passed',
  restingLabel: 'Resting',
  occupationLabel: 'Occupation / Calling',
  biographicalNotes: 'Biographical Notes',
  parentsLabel: 'Parents',
  addParents: 'Add Parents',
  addSecondParent: 'Add Second Parent',
  noParentsNote: 'No parental lineage recorded above.',
  unionsDescendantsLabel: 'Unions & Descendants',
  addSpouse: 'Add Spouse',
  soloBranch: 'Solo Lineage Branch',
  addCoParent: 'Add Co-Parent',
  childrenCount: (n) => `Children (${n})`,
  addChild: 'Add Child',
  noChildrenNote: 'No children recorded in this union.',
  noUnionsNote: 'No spouses or children recorded yet.',
  siblingsLabel: 'Siblings',
  addSibling: 'Add Sibling',
  noSiblingsNote: 'No siblings recorded.',
  editProfile: 'Edit Profile',
  submitEdit: 'Submit Edit',
  removePerson: 'Delete',
  requestDeleteOwn: 'Delete My Entry',
  confirmRemove: 'Confirm Delete',
  cancel: 'Cancel',
  adminOnlyDeleteHint: 'View-only entry — only editable by original submitter or Administrator',
  editOnlyAuthorizedHint: 'Only the Administrator or original submitter can edit this profile',
  privateContactLabel: 'Private Phone (Authorized Only)',
  openAdminSettingsBtn: 'Admin Settings',
  adminSettingsEyebrow: 'Ajithkumar · Primary Administrator Controls',
  adminSettingsTitle: 'Administrator Settings',
  adminSettingsOwnerNote: 'Exclusive governance & lineage-protected record management.',
  adminSettingsDeleteSection: 'Lineage-Protected Record Deletion',
  adminSettingsDeleteSub:
    'Terminal/leaf entries with no dependent generations may be permanently removed after confirmation. Nodes anchoring descendants or ancestral branches are protected.',
  adminSettingsSearchPlaceholder: 'Search members to review deletion eligibility…',
  adminLeafBadge: 'Leaf node · Safe to delete',
  adminProtectedDescendants: (n) =>
    `Protected: ${n} connected descendant${n === 1 ? '' : 's'} depend on this node`,
  adminProtectedBridge:
    'Protected: connects a linked ancestral branch — remove outer leaf nodes first',
  adminConfirmDeleteTitle: 'Confirm Permanent Deletion',
  adminConfirmDeleteBody: (name) =>
    `Permanently remove "${name}" from the family chronicle? This action cannot be undone.`,
  adminPermanentDeleteBtn: 'Permanently Delete Record',
  adminPendingDeletionRequests: 'Pending User Deletion Requests',
  ownEntryBadge: 'Your Submission',
  adminColumnEyebrow: 'Administrator Governance',
  adminColumnTitle: 'Lineage Edit Ledger',
  adminColumnCollapse: 'Collapse Edit Column',
  adminColumnExpand: 'Open Admin Edit Column',
  addEntryLabel: 'Add Entry',
  readOnlyAuthorHint: 'Read-only (submitted by another member)',

  profileModalEyebrow: 'Individual Chronicle',
  tabOverviewCalling: 'Overview & Calling',
  tabConnections: 'Family Connections',
  tabEditPhoto: 'Edit & Portrait',
  closeLabel: 'Close',
  uploadPhoto: 'Upload Photo',
  changePhoto: 'Change',
  inspectPortrait: 'Inspect Full-Resolution Portrait',

  registryEyebrow: 'Lineage Registry',
  titleRoot: 'Establish Founding Individual',
  titleEdit: (name) => `Edit Profile — ${name}`,
  titleAddSpouse: (name) => `Add Spouse or Partner for ${name}`,
  titleAddChild: (name) => `Add Child of ${name}`,
  titleAddParents: (name) => `Add Parents of ${name}`,
  titleAddSecondParent: (name) => `Add Second Parent of ${name}`,
  titleAddSibling: (name) => `Add Sibling of ${name}`,
  createNewProfile: 'Create New Profile',
  linkExistingProfile: 'Link Existing Individual',
  archivalPortrait: 'Archival Portrait',
  dropPortraitHint: 'Drop portrait or click to upload',
  replacePhoto: 'Replace Photo',
  uploadPortrait: 'Upload Portrait',
  resetLabel: 'Reset',
  cropZoom: 'Crop Zoom',
  dragSubjectHint: 'Drag image to center subject',
  unifiedNameLabel: 'Unified Full Name (English & Tamil) *',
  unifiedNamePlaceholder: 'Full unified name (e.g. Julian Henri Vance-Moreau)',
  nameEnglishLabel: 'Name (English)',
  nameEnglishPlaceholder: 'e.g. Selvamani Natarajan',
  nameTamilLabel: 'பெயர் (தமிழ் / Tamil)',
  nameTamilPlaceholder: 'எ.கா. செல்வமணி நடராஜன்',
  genderLabel: 'Gender',
  genderUnspecified: 'Unspecified',
  genderFemale: 'Female',
  genderMale: 'Male',
  genderNonbinary: 'Non-binary',
  occupationFieldLabel: 'Occupation / Calling (Modal Only)',
  occupationEnglishLabel: 'Occupation (English)',
  occupationTamilLabel: 'தொழில் (தமிழ் / Tamil)',
  occupationPlaceholder: 'Hidden from 3D view; shown in modal',
  occupationTamilPlaceholder: 'எ.கா. கட்டிடக்கலைப் பேராசிரியர்',
  occupationHiddenNote: 'Strictly hidden on the 3D canvas; displayed inside individual profile tabs.',
  birthYearLabel: 'Birth Year',
  birthDateLabel: 'Full Birth Date',
  birthPlaceLabel: 'Birthplace',
  birthPlaceEnglishLabel: 'Location / Birthplace (English)',
  birthPlaceTamilLabel: 'பிறந்த ஊர் (தமிழ் / Tamil)',
  currentlyLiving: 'Currently living',
  passingYearLabel: 'Passing Year',
  passingDateLabel: 'Passing Date',
  restingPlaceLabel: 'Resting Place',
  restingPlaceEnglishLabel: 'Resting Place (English)',
  restingPlaceTamilLabel: 'நினைவிடம் (தமிழ் / Tamil)',
  epitaphLabel: 'Inscription / Epitaph',
  epitaphEnglishLabel: 'Epitaph / Motto (English)',
  epitaphTamilLabel: 'நினைவு வாசகம் (தமிழ்)',
  epitaphPlaceholder: 'Short memorable line or family adage',
  biographyLabel: 'Biography & Archival Notes',
  biographyEnglishLabel: 'Biographical Notes (English)',
  biographyTamilLabel: 'வாழ்க்கை வரலாறு (தமிழ் / Tamil)',
  biographyPlaceholder: 'Stories, milestones, and heritage notes…',
  biographyTamilPlaceholder: 'நினைவுகள், முக்கிய நிகழ்வுகள்…',
  autoTranslatePair: 'Auto-Translate Empty Pairs (Google Translate)',
  translatingFieldsLabel: 'Translating…',
  includeSecondParent: 'Include Second Parent in this parental union',
  secondParentNameLabel: 'Second Parent Name *',
  unionLocationEnglishLabel: 'Location (English)',
  unionLocationTamilLabel: 'இடம் (தமிழ் / Tamil)',
  unionRecordLabel: 'Union Record',
  unionTypeLabel: 'Union Type',
  unionMarriage: 'Marriage',
  unionPartnership: 'Partnership',
  unionOther: 'Other',
  unionYearLabel: 'Year',
  unionEndedLabel: 'Year Ended',
  unionLocationLabel: 'Location',
  unionNotesLabel: 'Archival Notes',
  searchExistingLabel: 'Search Existing Archive Profiles',
  noEligibleCandidates: 'No eligible existing profiles match your search.',
  saveChanges: 'Save & Confirm',
  submitForAdminApproval: 'Submit for Admin Approval',
  addToArchive: 'Add & Confirm',
  linkIndividual: 'Link Individual',

  emptyEyebrow: 'Empty Heirloom Vault',
  emptyHeading: 'Begin Your Family Chronicle',
  emptyBody:
    'Establish the first individual in your archive. Extend upward to ancestors, across to spouses and siblings, or downward through descendant generations.',
  exploreSample: 'Explore English Sample',
  exploreTamilSample: 'Explore Tamil Sample (தமிழ்)',
  importBundle: 'Import .heirloom.json',

  searchPlaceholder: 'Search individuals by name, birthplace, occupation, or year…',
  noSearchMatches: (q) => `No records in the archive match “${q}”.`,
  vaultEyebrow: 'Archive Vault',
  vaultTitle: 'Manage Family Chronicle',
  chronicleTitleSection: 'Chronicle Title',
  archiveNameLabel: 'Archive Name',
  archiveSubtitleLabel: 'Subtitle / Provenance',
  saveTitle: 'Save Title',
  exportPortableTitle: 'Export Portable Archive',
  exportPortableSub: 'Saves lineage JSON & high-res photos',
  importPortableTitle: 'Import Archive File',
  importPortableSub: 'Restore a .heirloom.json chronicle',
  startEmptyTitle: 'Start New Empty Tree',
  startEmptySub: 'Begin your own family lineage from scratch',
  loadSampleTitle: 'Load Vance–Moreau Sample',
  loadSampleSub: 'Five-generation English chronicle',
  loadTamilSampleTitle: 'Load Tamil Heirloom Sample',
  loadTamilSampleSub: 'மருதமலை–செந்தமிழ் வம்சாவளி',
  localVaultSection: 'Local Browser Vault',
  hybridStatusSection: 'Hybrid Storage & Update Architecture',
  hybridStatusDesc:
    'Zero-latency local IndexedDB + Cross-Tab BroadcastChannel sync active; pluggable cloud/SMS & OTA update hooks ready (Schema v2).',
  roleRepresentative: 'Family Representative',
  repDesignationTitle: 'External Family Representative (Admin Only)',
  repDesignationHint:
    'Designate a trusted branch representative mobile number for an external family. Grants review & approval rights for additions within this branch, with zero deletion rights.',
  repExternalBranchLabel: 'External family outside primary lineage',
  repMobileLabel: 'Representative Mobile (E.164)',
  repMobilePlaceholder: 'e.g. +91 98400 77777',
  repNameLabel: 'Representative Name',
  repNamePlaceholder: 'e.g. Subramanian Velan',
  repBadgeLabel: (name) => `Family Representative: ${name}`,
  branchApprovalsTab: 'Branch Approvals',
  repNoDeletePolicyNote:
    'Scoped Branch Representative — may review & approve new additions within designated branch. Deletion rights remain strictly restricted to Administrator Settings.',
  scriptWhitelistNotice: 'Tamil Unicode script strictly enforced — Latin letters buffered/blocked.',
  spacebarCommitHint: 'Press Spacebar to commit buffer to Tamil text immediately',
  tamilPrimaryBadge: 'Tamil Primary',
  drmShieldTitle: 'Archive Media Redacted — Screen Capture Detected',
  drmShieldSubtitle:
    'Family portraits and private lineage details are automatically masked while screen capture, print, or unfocused inspection is active.',
  drmResumeBtn: 'Resume Protected View',
  drmPrintBlockedMsg: 'Printing and screenshots are restricted by Heirloom Lineage DRM Protection.',
  adminTabControls: 'Software Controls',
  adminTabDelete: 'Delete Profiles',
  adminTabDeletedNames: 'Deleted Names',
  adminOverrideConnectedWarning: (count) =>
    `Admin Override Warning: ${count} connected descendant(s) link through this node. Deleting will detach this node while preserving surviving descendants.`,
  adminOverrideBridgeWarning:
    'Admin Override Warning: Deleting this node will detach linked ancestral/spouse bridge connections.',
  adminSoftwareControlsTitle: 'Software Governance & Security Policies',
  adminArchiveIdentityTitle: 'Archive Identity',
  adminArchiveTitleLabel: 'Family Tree Title',
  adminArchiveSubtitleLabel: 'Subtitle / Heritage Note',
  adminSaveArchiveMetaBtn: 'Save Title',
  adminDrmLabel: 'DRM & Anti-Screenshot Shield',
  adminDrmDesc: 'Block screenshot keys, focus-loss capture, printing, and redact portraits on canvas.',
  adminMemberSubLabel: 'Allow Member Submissions',
  adminMemberSubDesc: 'When disabled, regular family members cannot submit new edits or additions.',
  adminGuestViewLabel: 'Allow Guest Read-Only View',
  adminGuestViewDesc: 'When disabled, visitors must verify via WhatsApp OTP before viewing the tree.',
  adminDefaultModeLabel: 'Default 3D View Mode',
  adminRepresentativesTitle: 'Designated Family Representatives',
  adminNoRepresentatives: 'No external branch representatives designated yet.',
  adminRevokeRepBtn: 'Revoke',
  adminVaultOpsTitle: 'Archive Backup & System Controls',
  adminExportBackupBtn: 'Export Archive Backup (.json)',
  adminDeletedNamesTitle: 'Deleted Names Registry',
  adminDeletedNamesDesc: 'Permanent audit trail of all profiles removed from this archive.',
  adminDeletedNamesEmpty: 'No profiles have been deleted from this archive yet.',
  adminClearDeletedLogBtn: 'Clear Log',
  adminDeletedOnLabel: 'Deleted',
  adminDeletedOverrideBadge: (count) => `${count} descendant link(s) detached`,
  submissionsLockedByAdmin: 'Submissions are currently paused by the Primary Administrator.',
  guestRestrictedTitle: 'Private Family Archive — Verification Required',
  guestRestrictedSubtitle:
    'Guest viewing has been restricted by the Administrator. Sign in with your WhatsApp mobile number to view the lineage.',
};

const TA: TranslationStrings = {
  appEyebrow: 'குடும்ப மரபு ஆவணம்',
  loadingArchive: 'ஆவணம் ஏற்றப்படுகிறது…',
  profilesCount: (n) => `${n} நபர்கள்`,
  tiersCount: (n) => `${n} தலைமுறைகள்`,
  modeProgressive: 'குவிக்கப்பட்ட காட்சி',
  modeLineage: 'நேரடி வம்சாவளி',
  modeComplete: 'முழு மரம்',
  indexSearch: 'அட்டவணை',
  frameTree: 'மரத்தை அமை',
  addFoundingPerson: 'முதல் நபரைச் சேர்',
  zoomIn: 'பெரிதாக்கு',
  zoomOut: 'சிறிதாக்கு',
  resetCenter: 'மீட்டமை & மையப்படுத்து',
  joystickLabel: 'நகர்த்தும் ஜாய்ஸ்டிக்',
  zoomWheelLabel: 'பெரிதாக்கும் சக்கரம்',
  cameraModeOverview: (tiltDeg, azimDeg) =>
    Math.abs(Math.abs(tiltDeg) - 12) <= 2 && Math.abs(azimDeg) <= 2
      ? '12° 3D பார்வை · ±45° சுழற்சி'
      : `${tiltDeg}° சாய்வு · ${azimDeg}° திசை (±45°)`,
  cameraModeBranch: 'பெரிதாக்கப்பட்ட கிளை · 2D நகர்வு மட்டும்',
  searchIndividualLabel: 'நபர் பெயர் / விவரம்',
  searchFatherLabel: 'தந்தையின் பெயர் (3 தலைமுறைகள்)',
  searchFatherPlaceholder: 'தந்தை / தாத்தா / கொள்ளுத் தாத்தா பெயர்…',
  fatherMetaLabel: (name) => `தந்தை: ${name}`,
  matchedGenDepth: (depth, name) =>
    depth === 1
      ? `1-ஆம் தலைமுறை தந்தை: ${name}`
      : depth === 2
        ? `2-ஆம் தலைமுறை தாத்தா: ${name}`
        : `3-ஆம் தலைமுறை கொள்ளுத் தாத்தா: ${name}`,
  deleteUnionLabel: 'இணைவுப் பதிவை நீக்கு',
  threeGenSearchBadge: '3-தலைமுறை தந்தைவழித் தேடல்',
  unfurlAll: 'அனைத்தையும் காட்டு',
  focusWindow: 'மையக் காட்சி',
  cameraHint:
    'படம்: 1-ஆம் 45% · 2-ஆம் 76% · 3-ஆம் வரலாறு · வெற்று இடம் படிப்படியாகப் பின்வாங்கும் (76%→45%→முழுப் பார்வை)',

  signIn: 'கைபேசி உள்நுழைவு',
  signOut: 'வெளியேறு',
  guestReadOnly: 'பார்வையாளர் (படிக்க மட்டும்)',
  roleAdmin: 'நிர்வாகி',
  roleMember: 'குடும்ப உறுப்பினர்',
  mobileAuthTitle: 'Project AD: Family Tree',
  mobileAuthEyebrow: 'WhatsApp கைபேசி சரிபார்ப்பு',
  mobileAuthSubtitle:
    'கடவுச்சொல் இன்றி உங்கள் கைபேசி எண்ணை மட்டும் உள்ளிட்டு WhatsApp-இல் 6-இலக்க OTP பெறுங்கள்.',
  yourNameLabel: 'உங்கள் பெயர் *',
  yourNamePlaceholder: 'எ.கா. கலைச்செல்வி அருண்',
  mobileNumberLabel: 'கைபேசி எண் *',
  mobilePlaceholder: '+91 98400 00001',
  sendOtp: '6-இலக்க WhatsApp OTP அனுப்பு',
  otpCodeLabel: '6-இலக்க WhatsApp OTP *',
  verifySignIn: 'சரிபார்த்து உள்நுழைக',
  changeNumber: 'எண்ணை மாற்று',
  localOtpNotice: (code) =>
    `WhatsApp 6-இலக்க OTP அனுப்பப்பட்டது: ${code}`,
  otpGatewayNote:
    'கைபேசி எண்ணைச் சமர்ப்பித்தவுடன் 6-இலக்க OTP தானாக உங்கள் WhatsApp-க்கு அனுப்பப்படும் (கடவுச்சொல் தேவையில்லை).',
  privatePhoneLabel: 'தனிப்பட்ட தொலைபேசி எண்',
  privatePhonePlaceholder: 'எ.கா. +91 98400 12345 (ரகசியப் பதிவு)',
  privatePhoneHint:
    'இந்த நபருக்கும் நிர்வாகிக்கும் மட்டுமே தெரியும் — பொது மரக் காட்சியிலும் பிற உறுப்பினர்களுக்கும் முற்றிலும் மறைக்கப்படும்.',
  personalEntriesSection: 'நீங்கள் பதிவிட்ட குடும்பப் பதிவுகள்',
  noPersonalEntries: 'உங்கள் கைபேசி எண்ணில் உறுதிசெய்யப்பட்ட பதிவுகள் இன்னும் இல்லை.',
  translatingLabel: 'மொழிபெயர்க்கப்படுகிறது…',
  clearFocus: 'முழு மரத்தையும் சமமாகக் காட்டு',
  adminSetupTitle: 'நிர்வாகி கைபேசி பதிவு',
  adminMobileLabel: 'அங்கீகரிக்கப்பட்ட நிர்வாகி கைபேசி எண்',
  setAsAdmin: 'நிர்வாகி எண்ணைப் புதுப்பி',
  quickAdminHint: 'நிர்வாகி எண்:',
  authRequiredNotice: 'புதிய தகவல்கள் அல்லது புகைப்படங்களைச் சேர்க்க கைபேசி உள்நுழைவு அவசியம்.',
  submittedForApprovalToast:
    'நிர்வாகியின் உறுதிப்படுத்தலுக்காகச் சமர்ப்பிக்கப்பட்டது. ஒப்புதலுக்குப் பின்னரே சேமிக்கப்படும்.',

  pendingQueueBtn: (count) => `ஒப்புதல் (${count})`,
  reviewQueueTitle: 'சமர்ப்பிப்பு உறுதிப்படுத்தல் வரிசை',
  reviewQueueEyebrow: 'நிர்வாகி கட்டுப்பாடு',
  noPendingSubmissions: 'ஒப்புதலுக்காகக் காத்திருக்கும் சமர்ப்பிப்புகள் இல்லை.',
  submittedBy: 'சமர்ப்பித்தவர்',
  approveAndPublish: 'உறுதிசெய்து வெளியிடு',
  rejectSubmission: 'நிராகரி',
  withdrawMySubmission: 'என் சமர்ப்பிப்பை நீக்கு',
  statusPending: 'உறுதிப்படுத்தலுக்குக் காத்திருக்கிறது',
  statusApproved: 'உறுதிசெய்யப்பட்டது',
  statusRejected: 'நிராகரிக்கப்பட்டது',
  mySubmissionsTab: 'என் சமர்ப்பிப்புகள்',
  adminReviewTab: 'நிலுவையில் உள்ளவை',

  dossierTitle: 'தனிநபர் ஆவணம்',
  openFullProfile: 'முழு சுயவிவரம் & தொழில்',
  doubleClickHint: 'பெரிதாக்கப்பட்ட 3D படத்தைக் கிளிக் செய்தால் முழு சுயவிவரம் திறக்கும்',
  revealAncestors: (n) => `முன்னோர்களைக் காட்டு (${n})`,
  revealDescendants: (n) => `வழித்தோன்றல்களைக் காட்டு (${n})`,
  foldDescendants: 'வழித்தோன்றல்களை மடக்கு',
  vitalChronicle: 'வாழ்க்கைக் குறிப்பு',
  bornLabel: 'பிறப்பு',
  birthplaceLabel: 'பிறந்த ஊர்',
  passedLabel: 'மறைவு',
  restingLabel: 'நினைவிடம்',
  occupationLabel: 'தொழில் / பணி',
  biographicalNotes: 'வாழ்க்கை வரலாறு',
  parentsLabel: 'பெற்றோர்',
  addParents: 'பெற்றோரைச் சேர்',
  addSecondParent: 'இரண்டாம் பெற்றோரைச் சேர்',
  noParentsNote: 'பெற்றோர் தகவல் இன்னும் சேர்க்கப்படவில்லை.',
  unionsDescendantsLabel: 'திருமணம் & வழித்தோன்றல்கள்',
  addSpouse: 'துணைவரைச் சேர்',
  soloBranch: 'தனிப் பெற்றோர் கிளை',
  addCoParent: 'துணைப் பெற்றோரைச் சேர்',
  childrenCount: (n) => `பிள்ளைகள் (${n})`,
  addChild: 'பிள்ளையைச் சேர்',
  noChildrenNote: 'இந்த இணையரில் பிள்ளைகள் பதிவு இல்லை.',
  noUnionsNote: 'துணைவர் அல்லது பிள்ளைகள் பதிவு இல்லை.',
  siblingsLabel: 'உடன்பிறப்புகள்',
  addSibling: 'உடன்பிறப்பைச் சேர்',
  noSiblingsNote: 'உடன்பிறப்புகள் பதிவு இல்லை.',
  editProfile: 'திருத்து',
  submitEdit: 'திருத்தம் சமர்ப்பி',
  removePerson: 'நீக்கு',
  requestDeleteOwn: 'என் பதிவை நீக்கு',
  confirmRemove: 'நீக்கத்தை உறுதிசெய்',
  cancel: 'ரத்து செய்',
  adminOnlyDeleteHint: 'படிக்க மட்டும் — நிர்வாகி அல்லது சமர்ப்பித்தவர் மட்டுமே திருத்த முடியும்',
  editOnlyAuthorizedHint: 'நிர்வாகி அல்லது சமர்ப்பித்தவர் மட்டுமே இந்தப் பதிவைத் திருத்த முடியும்',
  privateContactLabel: 'தனிப்பட்ட கைபேசி (அங்கீகரிக்கப்பட்டவர்களுக்கு மட்டும்)',
  openAdminSettingsBtn: 'நிர்வாகி அமைப்புகள்',
  adminSettingsEyebrow: 'அஜித்குமார் · முதன்மை நிர்வாகி கட்டுப்பாடுகள்',
  adminSettingsTitle: 'நிர்வாகி அமைப்புகள்',
  adminSettingsOwnerNote: 'முழு நிர்வாகக் கட்டுப்பாடுகள் & வம்சாவளிப் பாதுகாப்புடன் பதிவு நீக்கம்.',
  adminSettingsDeleteSection: 'வம்சாவளிப் பாதுகாப்புப் பதிவு நீக்கம்',
  adminSettingsDeleteSub:
    'பிள்ளைகள் அல்லது சார்புக் கிளைகள் இல்லாத இறுதிப் பதிவுகளை மட்டுமே உறுதிப்படுத்தலுக்குப் பிறகு நிரந்தரமாக நீக்க முடியும். முன்னோர்/பிள்ளை இணைப்புப் பதிவுகள் பாதுகாக்கப்பட்டுள்ளன.',
  adminSettingsSearchPlaceholder: 'நீக்கத் தகுதியைச் சரிபார்க்க நபரைத் தேடுக…',
  adminLeafBadge: 'இறுதிப் பதிவு · நீக்கத் தகுதியானது',
  adminProtectedDescendants: (n) =>
    `பாதுகாக்கப்பட்டது: ${n} சார்பு வாரிசு(கள்) இந்தப் பதிவைச் சார்ந்துள்ளனர்`,
  adminProtectedBridge:
    'பாதுகாக்கப்பட்டது: இணைக்கப்பட்ட முன்னோர் கிளையைத் தாங்குகிறது — முதலில் வெளிப் பதிவுகளை நீக்கவும்',
  adminConfirmDeleteTitle: 'நிரந்தர நீக்கத்தை உறுதிசெய்',
  adminConfirmDeleteBody: (name) =>
    `"${name}" பதிவைக் குடும்ப ஆவணத்திலிருந்து நிரந்தரமாக நீக்கவா? இதைத் திரும்பப் பெற முடியாது.`,
  adminPermanentDeleteBtn: 'பதிவை நிரந்தரமாக நீக்கு',
  adminPendingDeletionRequests: 'நிலுவையில் உள்ள பயனர் நீக்கக் கோரிக்கைகள்',
  ownEntryBadge: 'நீங்கள் சேர்த்தது',
  adminColumnEyebrow: 'நிர்வாகி கட்டுப்பாடு',
  adminColumnTitle: 'வம்சாவளி திருத்தப் பட்டியல்',
  adminColumnCollapse: 'திருத்தப் பட்டியலைச் சுருக்கு',
  adminColumnExpand: 'நிர்வாகி திருத்தப் பட்டியலைத் திற',
  addEntryLabel: 'புதிய பதிவு',
  readOnlyAuthorHint: 'படிக்க மட்டும் (வேறொரு உறுப்பினர் சேர்த்தது)',

  profileModalEyebrow: 'தனிநபர் வரலாறு',
  tabOverviewCalling: 'சுயவிவரம் & தொழில்',
  tabConnections: 'குடும்ப உறவுகள்',
  tabEditPhoto: 'திருத்து & புகைப்படம்',
  closeLabel: 'மூடு',
  uploadPhoto: 'படம் பதிவேற்று',
  changePhoto: 'மாற்று',
  inspectPortrait: 'முழு அளவு படத்தைப் பார்',

  registryEyebrow: 'வம்சாவளிப் பதிவேடு',
  titleRoot: 'முதல் குடும்ப உறுப்பினரை உருவாக்கு',
  titleEdit: (name) => `சுயவிவரம் திருத்து — ${name}`,
  titleAddSpouse: (name) => `${name} — துணைவரைச் சேர்`,
  titleAddChild: (name) => `${name} — பிள்ளையைச் சேர்`,
  titleAddParents: (name) => `${name} — பெற்றோரைச் சேர்`,
  titleAddSecondParent: (name) => `${name} — இரண்டாம் பெற்றோரைச் சேர்`,
  titleAddSibling: (name) => `${name} — உடன்பிறப்பைச் சேர்`,
  createNewProfile: 'புதிய சுயவிவரம் உருவாக்கு',
  linkExistingProfile: 'உள்ள நபரை இணை',
  archivalPortrait: 'நினைவுப் புகைப்படம்',
  dropPortraitHint: 'புகைப்படத்தை இழுக்கவும் அல்லது கிளிக் செய்க',
  replacePhoto: 'படம் மாற்று',
  uploadPortrait: 'புகைப்படம் சேர்',
  resetLabel: 'மீட்டமை',
  cropZoom: 'பட பெரிதாக்கம்',
  dragSubjectHint: 'முகத்தை மையப்படுத்த படத்தை நகர்த்தவும்',
  unifiedNameLabel: 'முழுப் பெயர் (ஆங்கிலம் & தமிழ்) *',
  unifiedNamePlaceholder: 'முழுப் பெயர் (எ.கா. அருண்மொழி மருதமலை)',
  nameEnglishLabel: 'பெயர் (English)',
  nameEnglishPlaceholder: 'எ.கா. Arunmozhi Marudhamalai',
  nameTamilLabel: 'முழுப் பெயர் (தமிழ்)',
  nameTamilPlaceholder: 'எ.கா. அருண்மொழி மருதமலை',
  genderLabel: 'பாலினம்',
  genderUnspecified: 'குறிப்பிடப்படாதது',
  genderFemale: 'பெண்',
  genderMale: 'ஆண்',
  genderNonbinary: 'மற்றவை',
  occupationFieldLabel: 'தொழில் / பணி (தனிப் பெட்டியில் மட்டும்)',
  occupationEnglishLabel: 'தொழில் (English)',
  occupationTamilLabel: 'தொழில் / பணி (தமிழ்)',
  occupationPlaceholder: 'e.g. Professor of Architecture',
  occupationTamilPlaceholder: '3D காட்சியில் மறைக்கப்படும்; சுயவிவரத்தில் தெரியும்',
  occupationHiddenNote: '3D மரக் காட்சியில் மறைக்கப்பட்டு, தனிநபர் சுயவிவரப் பெட்டியில் மட்டுமே காட்டப்படும்.',
  birthYearLabel: 'பிறந்த ஆண்டு',
  birthDateLabel: 'பிறந்த தேதி',
  birthPlaceLabel: 'பிறந்த ஊர்',
  birthPlaceEnglishLabel: 'பிறந்த ஊர் (English)',
  birthPlaceTamilLabel: 'பிறந்த ஊர் (தமிழ்)',
  currentlyLiving: 'உயிருடன் உள்ளார்',
  passingYearLabel: 'மறைந்த ஆண்டு',
  passingDateLabel: 'மறைந்த தேதி',
  restingPlaceLabel: 'நினைவிடம்',
  restingPlaceEnglishLabel: 'நினைவிடம் (English)',
  restingPlaceTamilLabel: 'நினைவிடம் (தமிழ்)',
  epitaphLabel: 'நினைவு வாசகம்',
  epitaphEnglishLabel: 'நினைவு வாசகம் (English)',
  epitaphTamilLabel: 'நினைவு வாசகம் (தமிழ்)',
  epitaphPlaceholder: 'குடும்ப நினைவு வரி',
  biographyLabel: 'வாழ்க்கைக் குறிப்பு & வரலாறு',
  biographyEnglishLabel: 'வாழ்க்கை வரலாறு (English)',
  biographyTamilLabel: 'வாழ்க்கை வரலாறு (தமிழ்)',
  biographyPlaceholder: 'Stories, milestones, and heritage notes…',
  biographyTamilPlaceholder: 'நினைவுகள், முக்கிய நிகழ்வுகள்…',
  autoTranslatePair: 'காலி புலங்களைத் தானாக மொழிபெயர் (Google Translate)',
  translatingFieldsLabel: 'மொழிபெயர்க்கிறது…',
  includeSecondParent: 'இரண்டாம் பெற்றோரையும் இணைத்துச் சேர்',
  secondParentNameLabel: 'இரண்டாம் பெற்றோர் பெயர் *',
  unionLocationEnglishLabel: 'இடம் (English)',
  unionLocationTamilLabel: 'இடம் (தமிழ்)',
  unionRecordLabel: 'திருமண / இணைவுப் பதிவு',
  unionTypeLabel: 'இணைவு வகை',
  unionMarriage: 'திருமணம்',
  unionPartnership: 'வாழ்க்கை இணைவு',
  unionOther: 'மற்றவை',
  unionYearLabel: 'ஆண்டு',
  unionEndedLabel: 'முடிவு ஆண்டு',
  unionLocationLabel: 'இடம்',
  unionNotesLabel: 'குறிப்புகள்',
  searchExistingLabel: 'ஆவணத்தில் உள்ள நபர்களைத் தேடு',
  noEligibleCandidates: 'பொருத்தமான பதிவுகள் இல்லை.',
  saveChanges: 'சேமித்து உறுதிசெய்',
  submitForAdminApproval: 'நிர்வாகி ஒப்புதலுக்கு அனுப்பு',
  addToArchive: 'சேர்த்து உறுதிசெய்',
  linkIndividual: 'நபரை இணை',

  emptyEyebrow: 'புதிய குடும்பப் பெட்டகம்',
  emptyHeading: 'உங்கள் குடும்ப வரலாற்றைத் தொடங்குங்கள்',
  emptyBody:
    'முதல் நபரைப் பதிவு செய்யுங்கள். அங்கிருந்து முன்னோர்கள், துணைவர், உடன்பிறப்புகள் மற்றும் பிள்ளைகளை இணைத்து 3D குடும்ப மரத்தை உருவாக்கலாம்.',
  exploreSample: 'ஆங்கில மாதிரி மரம்',
  exploreTamilSample: 'தமிழ் மாதிரி மரம் (மருதமலை)',
  importBundle: '.heirloom.json இறக்குமதி',

  searchPlaceholder: 'பெயர், ஊர், தொழில் அல்லது ஆண்டு மூலம் தேடுக…',
  noSearchMatches: (q) => `“${q}” என்பதற்குப் பொருத்தமான பதிவுகள் இல்லை.`,
  vaultEyebrow: 'ஆவணப் பெட்டகம்',
  vaultTitle: 'குடும்ப ஆவண மேலாண்மை',
  chronicleTitleSection: 'ஆவணத் தலைப்பு',
  archiveNameLabel: 'குடும்ப மரத்தின் பெயர்',
  archiveSubtitleLabel: 'துணைத் தலைப்பு',
  saveTitle: 'தலைப்பைச் சேமி',
  exportPortableTitle: 'ஆவணத்தை ஏற்றுமதி செய்',
  exportPortableSub: 'தரவு & உயர்தரப் படங்களைச் சேமி',
  importPortableTitle: 'ஆவணத்தை இறக்குமதி செய்',
  importPortableSub: '.heirloom.json கோப்பை ஏற்று',
  startEmptyTitle: 'புதிய வெற்று மரம் தொடங்கு',
  startEmptySub: 'புதிய குடும்ப மரத்தை முதலில் இருந்து உருவாக்கு',
  loadSampleTitle: 'ஆங்கில மாதிரி மரம் ஏற்று',
  loadSampleSub: 'Vance–Moreau ஐந்து தலைமுறை மரம்',
  loadTamilSampleTitle: 'தமிழ் மாதிரி மரம் ஏற்று',
  loadTamilSampleSub: 'மருதமலை–செந்தமிழ் நான்கு தலைமுறை வம்சாவளி',
  localVaultSection: 'உள்ளூர் சேமிப்பகம்',
  hybridStatusSection: 'கலப்பு சேமிப்பு & புதுப்பிப்பு அமைப்பு',
  hybridStatusDesc:
    'பூஜ்ஜிய தாமத IndexedDB + குறுக்கு-தாவல் ஒத்திசைவு செயல்பாட்டில் உள்ளது; எதிர்கால இணைய சேவை & மென்பொருள் புதுப்பிப்பு இணைப்புகள் தயாராக உள்ளன.',
  roleRepresentative: 'குடும்பப் பிரதிநிதி',
  repDesignationTitle: 'வெளி குடும்பப் பிரதிநிதி நியமனம் (நிர்வாகி மட்டும்)',
  repDesignationHint:
    'முதன்மைக் குடும்பத்திற்கு வெளியிலுள்ள கிளைக்கு நம்பகமான பிரதிநிதி கைபேசி எண்ணை நியமிக்கவும். இக்கிளைக்குள் புதிய உறுப்பினர்களை ஏற்கும் உரிமை உண்டு; ஆனால் எவ்வித நீக்க உரிமையும் கிடையாது.',
  repExternalBranchLabel: 'வெளி குடும்பக் கிளை (External Family)',
  repMobileLabel: 'பிரதிநிதி கைபேசி எண் (E.164)',
  repMobilePlaceholder: 'எ.கா. +91 98400 77777',
  repNameLabel: 'பிரதிநிதி பெயர்',
  repNamePlaceholder: 'எ.கா. சுப்பிரமணியன் வேலன்',
  repBadgeLabel: (name) => `குடும்பப் பிரதிநிதி: ${name}`,
  branchApprovalsTab: 'கிளை ஒப்புதல்கள்',
  repNoDeletePolicyNote:
    'குடும்பப் பிரதிநிதி — உங்கள் கிளைக்குள் புதிய உறவுகளை ஏற்கலாம். எந்தவொரு பதிவையும் நீக்கும் அதிகாரம் முதன்மை நிர்வாகி அமைப்புகளில் மட்டுமே உள்ளது.',
  scriptWhitelistNotice: 'தமிழ் Unicode எழுத்துகள் மட்டுமே அனுமதிக்கப்படும் — ஆங்கில எழுத்துகள் தடுக்கப்பட்டன.',
  spacebarCommitHint: 'Space அழுத்தியவுடன் உடனடியாகத் தமிழ் எழுத்தாகப் பதியும்',
  tamilPrimaryBadge: 'தமிழ் முதன்மை',
  drmShieldTitle: 'திரைப்பதிவு பாதுகாப்பு — ஆவணப் படங்கள் மறைக்கப்பட்டன',
  drmShieldSubtitle:
    'திரைப்பிடிப்பு (Screenshot), திரைப்பதிவு அல்லது அச்சு முயற்சியின்போது குடும்பப் புகைப்படங்களும் தனிப்பட்ட விவரங்களும் தானாக மறைக்கப்படும்.',
  drmResumeBtn: 'பாதுகாப்பான காட்சிக்குத் திரும்பு',
  drmPrintBlockedMsg: 'குடும்ப ஆவணப் பாதுகாப்பு விதிகளின்படி அச்சிடுதல் மற்றும் திரைப்பிடிப்பு தடைசெய்யப்பட்டுள்ளது.',
  adminTabControls: 'மென்பொருள் கட்டுப்பாடு',
  adminTabDelete: 'நபர்களை நீக்கு',
  adminTabDeletedNames: 'நீக்கப்பட்ட பெயர்கள்',
  adminOverrideConnectedWarning: (count) =>
    `நிர்வாகி சிறப்பு எச்சரிக்கை: ${count} சந்ததிப் பதிவுகள் இந்த நபருடன் இணைக்கப்பட்டுள்ளன. நீக்கினால் இணைப்புகள் துண்டிக்கப்பட்டு சந்ததிகள் பாதுகாக்கப்படும்.`,
  adminOverrideBridgeWarning:
    'நிர்வாகி சிறப்பு எச்சரிக்கை: இந்த நபரை நீக்கினால் மூதாதையர்/துணை இணைப்புகள் துண்டிக்கப்படும்.',
  adminSoftwareControlsTitle: 'மென்பொருள் பாதுகாப்பு & அணுகல் கட்டுப்பாடுகள்',
  adminArchiveIdentityTitle: 'ஆவணத் தலைப்பு & அடையாளம்',
  adminArchiveTitleLabel: 'குடும்ப மரத் தலைப்பு',
  adminArchiveSubtitleLabel: 'துணைத் தலைப்பு / குறிப்பு',
  adminSaveArchiveMetaBtn: 'தலைப்பைச் சேமி',
  adminDrmLabel: 'DRM & திரைப்பிடிப்புத் தடுப்பு',
  adminDrmDesc: 'திரைப்பிடிப்பு, அச்சிடுதல் மற்றும் திரை மறைப்புப் பாதுகாப்பை இயக்கு/நிறுத்து.',
  adminMemberSubLabel: 'உறுப்பினர் பரிந்துரைகளை அனுமதி',
  adminMemberSubDesc: 'நிறுத்தப்பட்டால், சாதாரண உறுப்பினர்கள் புதிய மாற்றங்களைச் சமர்ப்பிக்க முடியாது.',
  adminGuestViewLabel: 'பார்வையாளர் (Guest) பார்வையை அனுமதி',
  adminGuestViewDesc: 'நிறுத்தப்பட்டால், WhatsApp OTP உள்நுழைவு இல்லாமல் மரத்தைப் பார்க்க முடியாது.',
  adminDefaultModeLabel: 'இயல்புநிலை 3D காட்சி முறை',
  adminRepresentativesTitle: 'நியமிக்கப்பட்ட குடும்பப் பிரதிநிதிகள்',
  adminNoRepresentatives: 'வெளிக் கிளைப் பிரதிநிதிகள் எவரும் இன்னும் நியமிக்கப்படவில்லை.',
  adminRevokeRepBtn: 'ரத்து செய்',
  adminVaultOpsTitle: 'தரவு காப்பு & கணினி கட்டுப்பாடுகள்',
  adminExportBackupBtn: 'முழு காப்பு நகல் (.json) ஏற்றுமதி',
  adminDeletedNamesTitle: 'நீக்கப்பட்ட பெயர்கள் பட்டியல்',
  adminDeletedNamesDesc: 'இந்த ஆவணத்திலிருந்து நீக்கப்பட்ட அனைத்து நபர்களின் நிரந்தரப் பதிவு.',
  adminDeletedNamesEmpty: 'இந்த ஆவணத்திலிருந்து இதுவரை எந்தப் பெயரும் நீக்கப்படவில்லை.',
  adminClearDeletedLogBtn: 'பட்டியலைத் துடை',
  adminDeletedOnLabel: 'நீக்கப்பட்டது',
  adminDeletedOverrideBadge: (count) => `${count} சந்ததி இணைப்பு(கள்) துண்டிக்கப்பட்டன`,
  submissionsLockedByAdmin: 'முதன்மை நிர்வாகி புதிய சமர்ப்பிப்புகளைத் தற்காலிகமாக நிறுத்தி வைத்துள்ளார்.',
  guestRestrictedTitle: 'தனிப்பட்ட குடும்ப ஆவணம் — உள்நுழைவு தேவை',
  guestRestrictedSubtitle:
    'நிர்வாகியால் பார்வையாளர் அணுகல் கட்டுப்படுத்தப்பட்டுள்ளது. மரத்தைக் காண WhatsApp கைபேசி எண்ணால் உள்நுழையவும்.',
};

export function getTranslations(lang: LanguageCode): TranslationStrings {
  return lang === 'ta' ? TA : EN;
}
