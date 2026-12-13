import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  dispatchNotificationEvent,
  migrateArchiveSchema,
  registerNotificationProtocol,
  registerTranslationProvider,
} from '../../core/updateHooks';
import {
  createSampleHeirloomArchive,
  createTamilSampleArchive,
} from '../../data/seedLineage';
import {
  TIER1_FOCUS_ZOOM_NORMALIZED,
  TIER2_PORTRAIT_ZOOM_NORMALIZED,
  computeCameraLimitsForDistance,
  computeFrustumVisibleIds,
  computeFullExtentsDistance,
  computePreservedPitchFocusPose,
  computeTiltAngleForDistance,
  distanceToZoomNormalized,
  resolveSpacebarAction,
  resolveTieredSceneClick,
  zoomNormalizedToDistance,
} from '../../scene/HeirloomScene';
import {
  detectLanguage,
  enrichDraftWithBilingualTranslations,
  getSemanticTamilOptions,
  refineContextualTranslation,
  resolveCommittedEnglishWord,
  resolvePersonLocalizedField,
  translateEnglishToTamil,
  translatePersonFields,
  translateTamilToEnglish,
} from '../../services/translationService';
import { exportArchiveBundle, importArchiveBundle } from '../../storage/archiveDb';
import type { PersonDraft, PrivatePhoneRecord, UserSession } from '../../types/lineage';
import { isCaptureShortcutEvent } from '../../services/screenProtection';
import {
  clearCustomEntrySound,
  getEntrySoundState,
  initAndPlayEntrySound,
  toggleEntrySoundMute,
} from '../../services/soundService';
import {
  getLocalTamilTransliterations,
  whitelistUnicodeTamil,
} from '../../services/transliterationService';
import {
  formatDateMaskInput,
  formatLocalizedFullDate,
  validateBirthPassingChronology,
} from '../dateValidation';
import { validateCrossLingualPair, validatePersonDraftLinguisticSync } from '../linguisticValidation';
import { computeLineageLayout, LAYOUT_CONSTANTS } from '../layout3d';
import {
  addChild,
  addParents,
  addRootPerson,
  addSibling,
  addSpouse,
  computeActiveBranchSets,
  computeFocusedChainIds,
  computeKinshipLabel,
  computeLineageSets,
  computeRepresentativeBranchScope,
  computeVisibleSubgraph,
  createEmptyArchive,
  deleteGuardedPerson,
  deletePerson,
  deleteUnion,
  evaluatePersonDeletionEligibility,
  expandAncestorsOf,
  expandDescendantsOf,
  expandNodeContext,
  formatFullName,
  getInitials,
  getRepresentativeRootIds,
  linkExistingChild,
  linkExistingParent,
  linkExistingSibling,
  linkExistingSpouse,
  searchProfilesByIndividualAndFather,
  seedInitialRevealedIds,
  syncSpousesGender,
  updatePersonProfile,
} from '../lineageGraph';
import {
  applySubmissionToArchive,
  canAccessPrivatePhone,
  canApproveSubmissionForArchive,
  canDeletePerson,
  canDeleteUnion,
  canDesignateRepresentative,
  canEditPerson,
  canEditUnion,
  canImmediateDeleteConfirmed,
  canManageArchiveSettings,
  createPendingSubmission,
  getPersonalOwnedPersonIds,
  getRepresentativeScopedIds,
  resolveEffectiveUserRole,
} from '../rbac';

function makeDraft(name: string, birthYear?: number): PersonDraft {
  return {
    name,
    gender: 'unspecified',
    birthYear,
    isLiving: true,
  };
}

describe('lineageGraph unified Name & Tamil support', () => {
  it('maintains bidirectional integrity across spouse, child, parent, and sibling creation', () => {
    let archive = createEmptyArchive('Test Archive');
    const rootRes = addRootPerson(archive, makeDraft('Alice Mercer', 1960));
    archive = rootRes.archive;

    const spouseRes = addSpouse(archive, rootRes.personId, makeDraft('Arthur Grant', 1958));
    archive = spouseRes.archive;
    expect(archive.people[rootRes.personId].unionIds).toEqual([spouseRes.unionId]);
    expect(archive.people[spouseRes.personId].unionIds).toEqual([spouseRes.unionId]);

    const childRes = addChild(archive, rootRes.personId, makeDraft('Clara Grant', 1988));
    archive = childRes.archive;
    expect(childRes.unionId).toBe(spouseRes.unionId);
    expect(archive.unions[spouseRes.unionId].childIds).toEqual([childRes.personId]);
    expect(archive.people[childRes.personId].parentUnionId).toBe(spouseRes.unionId);

    const sibRes = addSibling(archive, childRes.personId, makeDraft('Owen Grant', 1991));
    archive = sibRes.archive;
    expect(archive.unions[spouseRes.unionId].childIds).toEqual([
      childRes.personId,
      sibRes.personId,
    ]);

    const parentsRes = addParents(
      archive,
      rootRes.personId,
      makeDraft('Edward Mercer', 1930),
      makeDraft('Evelyn Mercer', 1932),
    );
    archive = parentsRes.archive;
    expect(archive.people[rootRes.personId].parentUnionId).toBe(parentsRes.unionId);
    expect(archive.unions[parentsRes.unionId].partnerIds).toHaveLength(2);
    expect(archive.unions[parentsRes.unionId].childIds).toEqual([rootRes.personId]);
  });

  it('prevents ancestral cycles when linking existing relatives', () => {
    let archive = createEmptyArchive('Cycle Guard');
    const p1 = addRootPerson(archive, makeDraft('Grandparent Line', 1920));
    archive = p1.archive;
    const p2 = addChild(archive, p1.personId, makeDraft('Parent Line', 1950));
    archive = p2.archive;
    const p3 = addChild(archive, p2.personId, makeDraft('Child Line', 1980));
    archive = p3.archive;

    expect(() => linkExistingChild(archive, p3.personId, p1.personId)).toThrow(/cycle/i);
    expect(() => linkExistingParent(archive, p1.personId, p3.personId)).toThrow(/descendant/i);
    expect(() => linkExistingSpouse(archive, p1.personId, p3.personId)).toThrow(/ancestor/i);
  });

  it('extracts Tamil grapheme initials and Tamil kinship labels accurately', () => {
    const tamilArchive = createTamilSampleArchive();
    const arun = tamilArchive.people['tp_arunmozhi'];
    const kalaichelvi = tamilArchive.people['tp_kalaichelvi'];
    expect(getInitials(arun)).toBe('அம');
    expect(getInitials(kalaichelvi)).toBe('கஅ');
    expect(computeKinshipLabel(tamilArchive, 'tp_senthamizh', 'tp_velan', 'ta')).toBe('தாத்தா');
    expect(computeKinshipLabel(tamilArchive, 'tp_senthamizh', 'tp_meenakshi', 'ta')).toBe('பாட்டி');
    expect(computeKinshipLabel(tamilArchive, 'tp_thamizhini', 'tp_velan', 'ta')).toBe('கொள்ளுத் தாத்தா');
    expect(computeKinshipLabel(tamilArchive, 'tp_arunmozhi', 'tp_kalaichelvi', 'ta')).toBe(
      'வாழ்க்கைத் துணைவர்',
    );
  });

  it('safely deletes an individual without corrupting unions or children', () => {
    const sample = createSampleHeirloomArchive();
    const res = deletePerson(sample, 'p_julian');
    expect(res.archive.people['p_julian']).toBeUndefined();
    expect(res.archive.unions['u_lucien_eleanor'].childIds).not.toContain('p_julian');
    expect(res.archive.unions['u_julian_naomi'].partnerIds).toEqual(['p_naomi']);
    expect(res.archive.unions['u_julian_naomi'].childIds).toEqual([
      'p_clara',
      'p_sebastian',
    ]);
    expect(res.nextFocusId).toBeTruthy();
  });

  it('computes progressive reveal, ancestor/descendant expansion, and kinship labels cleanly', () => {
    const sample = createSampleHeirloomArchive();
    const initial = seedInitialRevealedIds(sample, 'p_julian');

    expect(initial.has('p_henri')).toBe(false);
    expect(initial.has('p_milo')).toBe(false);
    expect(initial.has('p_lucien')).toBe(true);
    expect(initial.has('p_clara')).toBe(true);

    const subInitial = computeVisibleSubgraph(sample, 'progressive', 'p_julian', initial);
    expect(subInitial.hiddenAncestorCounts.get('p_lucien')).toBe(2);
    expect(subInitial.hiddenDescendantCounts.get('p_clara')).toBe(2);

    const afterClara = expandNodeContext(sample, initial, 'p_clara');
    expect(afterClara.has('p_milo')).toBe(true);
    expect(afterClara.has('p_iris')).toBe(true);

    const afterLucienUp = expandAncestorsOf(sample, afterClara, 'p_lucien', false);
    expect(afterLucienUp.has('p_henri')).toBe(true);
    expect(afterLucienUp.has('p_claire')).toBe(true);

    const afterSebDown = expandDescendantsOf(sample, afterLucienUp, 'p_sebastian', false);
    expect(afterSebDown.has('p_theo')).toBe(true);
    expect(afterSebDown.has('p_linnea')).toBe(true);

    const lineageSets = computeLineageSets(sample, 'p_milo');
    expect(lineageSets.ancestors.has('p_henri')).toBe(true);
    expect(lineageSets.ancestors.has('p_thomas')).toBe(true);
    expect(lineageSets.ancestors.has('p_celeste')).toBe(false);

    expect(computeKinshipLabel(sample, 'p_milo', 'p_henri')).toBe('Great-Great-Grandfather');
    expect(computeKinshipLabel(sample, 'p_clara', 'p_henri')).toBe('Great-Grandfather');
    expect(computeKinshipLabel(sample, 'p_julian', 'p_naomi')).toBe('Spouse / Partner');
    expect(computeKinshipLabel(sample, 'p_milo', 'p_theo')).toBe('1st Cousin');
  });
});

describe('RBAC, Admin Gating & Schema Migration', () => {
  const adminSession: UserSession = {
    mobileE164: '+919840000001',
    displayName: 'Administrator',
    role: 'admin',
    verifiedAt: Date.now(),
  };
  const memberASession: UserSession = {
    mobileE164: '+919840000002',
    displayName: 'Clara',
    role: 'member',
    verifiedAt: Date.now(),
  };
  const memberBSession: UserSession = {
    mobileE164: '+919840000003',
    displayName: 'Sebastian',
    role: 'member',
    verifiedAt: Date.now(),
  };

  it('enforces strict Admin confirmation and restricts member edits/deletes to own submissions', () => {
    const sample = createSampleHeirloomArchive('+919840000001');
    const julian = sample.people['p_julian'];

    // Guest cannot edit or delete
    expect(canEditPerson(null, julian)).toBe(false);
    expect(canDeletePerson(null, julian)).toBe(false);

    // Member A cannot edit or delete Admin-created entries
    expect(canEditPerson(memberASession, julian)).toBe(false);
    expect(canDeletePerson(memberASession, julian)).toBe(false);
    expect(() =>
      createPendingSubmission({
        archive: sample,
        session: memberASession,
        action: 'update-person',
        summary: 'Attempt unauthorized edit',
        payload: { targetPersonId: 'p_julian', primaryDraft: makeDraft('Hack', 1949) },
      }),
    ).toThrow(/Access denied/i);

    // Member A submits a new child -> staged in pending queue without mutating archive
    const pending = createPendingSubmission({
      archive: sample,
      session: memberASession,
      action: 'add-child',
      summary: 'Add child Leo',
      payload: { targetPersonId: 'p_clara', primaryDraft: makeDraft('Leo Albright', 2018) },
    });
    expect(pending.status).toBe('pending');
    expect(Object.keys(sample.people)).toHaveLength(21);

    // Member A cannot approve their own submission
    expect(() => applySubmissionToArchive(sample, pending, memberASession)).toThrow(/Administrator/i);

    // Admin approves & commits; created record retains Member A's mobile attribution
    const approved = applySubmissionToArchive(sample, pending, adminSession);
    expect(approved.focusPersonId).toBeTruthy();
    const newChild = approved.archive.people[approved.focusPersonId!];
    expect(newChild.name).toBe('Leo Albright');
    expect(newChild.createdByMobile).toBe(memberASession.mobileE164);

    // Member A can edit/delete their own authored record, while Member B cannot
    expect(canEditPerson(memberASession, newChild)).toBe(true);
    expect(canDeletePerson(memberASession, newChild)).toBe(true);
    expect(canEditPerson(memberBSession, newChild)).toBe(false);
    expect(canDeletePerson(memberBSession, newChild)).toBe(false);
    expect(canEditPerson(adminSession, newChild)).toBe(true);
    expect(canDeletePerson(adminSession, newChild)).toBe(true);
  });

  it('migrates v1 multi-part names cleanly into v2 unified Name records', () => {
    const v1Archive = {
      version: 1,
      id: 'legacy_1',
      title: 'Legacy Tree',
      people: {
        p1: {
          id: 'p1',
          firstName: 'Eleanor',
          middleName: 'Grace',
          lastName: 'Vance',
          gender: 'female',
          isLiving: false,
          unionIds: [],
        },
      },
      unions: {},
    };
    const migrated = migrateArchiveSchema(v1Archive);
    expect(migrated.version).toBe(2);
    expect(migrated.people['p1'].name).toBe('Eleanor Grace Vance');
  });
});

describe('layout3d collision-free amphitheater solver', () => {
  it('places all 5 generations in descending vertical tiers with zero horizontal overlap', () => {
    const sample = createSampleHeirloomArchive();
    const visible = computeVisibleSubgraph(sample, 'complete', 'p_julian', new Set());
    const layout = computeLineageLayout(sample, visible);

    expect(Object.keys(layout.nodes)).toHaveLength(Object.keys(sample.people).length);
    expect(layout.generations).toEqual([0, 1, 2, 3, 4]);

    for (const union of Object.values(sample.unions)) {
      const pNodes = union.partnerIds.map((id) => layout.nodes[id]);
      if (pNodes.length === 2) {
        expect(pNodes[0].generation).toBe(pNodes[1].generation);
        expect(pNodes[0].position.y).toBeCloseTo(pNodes[1].position.y, 4);
      }
      for (const cId of union.childIds) {
        const cNode = layout.nodes[cId];
        for (const pNode of pNodes) {
          expect(cNode.generation).toBeGreaterThan(pNode.generation);
          expect(cNode.position.y).toBeLessThan(pNode.position.y);
        }
      }
    }

    const byGen = new Map<number, Array<typeof layout.nodes[string]>>();
    for (const node of Object.values(layout.nodes)) {
      if (!byGen.has(node.generation)) byGen.set(node.generation, []);
      byGen.get(node.generation)!.push(node);
    }

    for (const [, layerNodes] of byGen.entries()) {
      layerNodes.sort((a, b) => a.flatX - b.flatX);
      for (let i = 1; i < layerNodes.length; i++) {
        const prev = layerNodes[i - 1];
        const curr = layerNodes[i];
        const flatDist = curr.flatX - prev.flatX;
        expect(flatDist).toBeGreaterThanOrEqual(LAYOUT_CONSTANTS.SPOUSE_SPACING - 0.01);

        const dx = curr.position.x - prev.position.x;
        const dz = curr.position.z - prev.position.z;
        const chordDist = Math.sqrt(dx * dx + dz * dz);
        expect(chordDist).toBeGreaterThan(LAYOUT_CONSTANTS.FRAME_WIDTH + 0.3);
      }
    }

    const sebX = layout.nodes['p_sebastian'].flatX;
    const elenaX = layout.nodes['p_elena'].flatX;
    const amaraX = layout.nodes['p_amara'].flatX;
    expect(sebX).toBeGreaterThan(Math.min(elenaX, amaraX));
    expect(sebX).toBeLessThan(Math.max(elenaX, amaraX));
  });

  it('handles parentless sibling brackets, solo parents, and portable JSON round-trip', async () => {
    let archive = createEmptyArchive('Roundtrip Chronicle');
    const r = addRootPerson(archive, makeDraft('Nora Alden', 1975));
    archive = r.archive;
    const s = addSibling(archive, r.personId, makeDraft('Leo Alden', 1978));
    archive = s.archive;
    const c = addChild(archive, r.personId, makeDraft('Maya Alden', 2004));
    archive = c.archive;

    const visible = computeVisibleSubgraph(archive, 'complete', r.personId, new Set());
    const layout = computeLineageLayout(archive, visible);

    expect(Object.keys(layout.nodes)).toHaveLength(3);
    expect(layout.nodes[r.personId].generation).toBe(layout.nodes[s.personId].generation);
    expect(layout.nodes[c.personId].generation).toBe(layout.nodes[r.personId].generation + 1);

    const bundle = await exportArchiveBundle(archive);
    const imported = await importArchiveBundle(JSON.stringify(bundle));
    expect(imported.title).toBe('Roundtrip Chronicle');
    expect(Object.keys(imported.people)).toHaveLength(3);
    expect(Object.keys(imported.unions)).toHaveLength(2);
  });
});

describe('Bilingual Auto-Translation, Camera Tilt, Private Phone & Virtualization', () => {
  it('resolves seeded bilingual biographies and translates custom notes via TranslationProvider hook', async () => {
    const sample = createSampleHeirloomArchive();
    const julian = sample.people['p_julian'];
    expect(resolvePersonLocalizedField(julian, 'biography', 'ta')).toContain('பேராசிரியர்');
    expect(resolvePersonLocalizedField(julian, 'biography', 'en')).toContain('architectural conservation');

    expect(detectLanguage('வணக்கம் தமிழ்')).toBe('ta');
    expect(detectLanguage('Hello Heritage')).toBe('en');

    registerTranslationProvider({
      id: 'mock-test-tx',
      translate: async (text, from, to) => `[${from}->${to}] ${text}`,
    });

    const tx = await translatePersonFields(
      {
        name: 'Selvamani Natarajan',
        biography: 'Built a historic stone library in Kyoto.',
        epitaph: undefined,
        occupation: undefined,
        birthPlace: undefined,
        restingPlace: undefined,
        translations: undefined,
      },
      'ta',
    );
    expect(tx.name?.ta).toBe('[en->ta] Selvamani Natarajan');
    expect(tx.biography?.ta).toBe('[en->ta] Built a historic stone library in Kyoto.');

    const dualDraft = await enrichDraftWithBilingualTranslations({
      name: 'Arun Narayanan',
      gender: 'male',
      isLiving: true,
      birthPlace: 'Madurai, Tamil Nadu',
      occupation: 'Structural Engineer',
      biography: 'Designed heritage bridges across Tamil Nadu.',
      translations: {
        name: { en: 'Arun Narayanan', ta: 'அருண் நாராயணன்' },
        birthPlace: { en: 'Madurai, Tamil Nadu' },
        occupation: { en: 'Structural Engineer' },
        biography: { en: 'Designed heritage bridges across Tamil Nadu.' },
      },
    });
    expect(dualDraft.translations?.name?.ta).toBe('அருண் நாராயணன்');
    expect(dualDraft.translations?.birthPlace?.ta).toBe('[en->ta] Madurai, Tamil Nadu');
    expect(dualDraft.translations?.occupation?.ta).toBe('[en->ta] Structural Engineer');
    expect(dualDraft.translations?.biography?.ta).toBe(
      '[en->ta] Designed heritage bridges across Tamil Nadu.',
    );
    expect(formatFullName(julian, 'ta')).toContain('ஜூலியன்');
    expect(formatFullName(julian, 'en')).toBe('Julian Henri Vance-Moreau');

    // Contextual glossaries & loanword cleanup (never literal transliteration)
    expect(refineContextualTranslation('மாஸ்டர் ஹோராலஜிஸ்ட்', 'ta', 'occupation')).toBe(
      'தலைமைக் கடிகாரக் கலைஞர்',
    );
    expect(refineContextualTranslation('சிவில் இன்ஜினியர்', 'ta', 'occupation')).toBe(
      'சிவில் பொறியாளர்',
    );
    expect(refineContextualTranslation('டாக்டர் அருண்', 'ta', 'name')).toBe('டாக்டர் அருண்');
    expect(
      resolvePersonLocalizedField(
        { ...julian, occupation: 'Master Horologist', translations: undefined },
        'occupation',
        'ta',
      ),
    ).toBe('தலைமைக் கடிகாரக் கலைஞர்');
  });

  it('maintains subtle 12-deg 3D perspective baseline and enforces ±45-deg constrained 4-direction orbit limits', () => {
    const expectedTiltRad = THREE.MathUtils.degToRad(12);
    expect(computeTiltAngleForDistance(7.8, false)).toBeCloseTo(expectedTiltRad, 5);
    expect(computeTiltAngleForDistance(14.35, false)).toBeCloseTo(expectedTiltRad, 5);
    expect(computeTiltAngleForDistance(20, false)).toBeCloseTo(expectedTiltRad, 5);
    expect(computeTiltAngleForDistance(20, true)).toBeCloseTo(expectedTiltRad, 5);

    const overviewLimits = computeCameraLimitsForDistance(20, false);
    expect(overviewLimits.mode).toBe('overview');
    expect(overviewLimits.rotationEnabled).toBe(true);
    expect(overviewLimits.maxAzimuth).toBeCloseTo(Math.PI / 4, 5);
    expect(overviewLimits.minPolar).toBeCloseTo(Math.PI / 4, 5);
    expect(overviewLimits.maxPolar).toBeCloseTo(Math.PI / 2, 5);

    const dynamicOverviewPanLock = computeCameraLimitsForDistance(40, false, 52 * 0.94);
    expect(dynamicOverviewPanLock.mode).toBe('branch');
    expect(dynamicOverviewPanLock.rotationEnabled).toBe(false);
    expect(dynamicOverviewPanLock.maxAzimuth).toBe(0);
    expect(dynamicOverviewPanLock.minPolar).toBeCloseTo(Math.PI / 2, 5);
    expect(dynamicOverviewPanLock.maxPolar).toBeCloseTo(Math.PI / 2, 5);

    const branchLimits = computeCameraLimitsForDistance(7.8, false);
    expect(branchLimits.mode).toBe('branch');
    expect(branchLimits.rotationEnabled).toBe(false);
    expect(branchLimits.maxAzimuth).toBe(0);
    expect(branchLimits.minPolar).toBeCloseTo(Math.PI / 2, 5);
    expect(branchLimits.maxPolar).toBeCloseTo(Math.PI / 2, 5);

    const sample = createSampleHeirloomArchive();
    const branchSets = computeActiveBranchSets(sample, 'p_julian');
    // Prominent active branch: Julian + direct ancestors + spouse + sibling circle + descendants
    expect(branchSets.activePersonIds.has('p_julian')).toBe(true);
    expect(branchSets.activePersonIds.has('p_lucien')).toBe(true);
    expect(branchSets.activePersonIds.has('p_eleanor')).toBe(true);
    expect(branchSets.activePersonIds.has('p_henri')).toBe(true);
    expect(branchSets.activePersonIds.has('p_thomas')).toBe(true);
    expect(branchSets.activePersonIds.has('p_naomi')).toBe(true);
    expect(branchSets.activePersonIds.has('p_clara')).toBe(true);
    expect(branchSets.activePersonIds.has('p_sebastian')).toBe(true);
    expect(branchSets.activePersonIds.has('p_milo')).toBe(true);
    expect(branchSets.activePersonIds.has('p_linnea')).toBe(true);
    expect(branchSets.activePersonIds.has('p_celeste')).toBe(true);
    expect(branchSets.activePersonIds.has('p_david')).toBe(true);
    expect(branchSets.activePersonIds.has('p_sora')).toBe(true);
    expect(branchSets.activeUnionIds.has('u_henri_claire')).toBe(true);
    expect(branchSets.activeUnionIds.has('u_lucien_eleanor')).toBe(true);
    expect(branchSets.activeUnionIds.has('u_julian_naomi')).toBe(true);
    expect(branchSets.activeUnionIds.has('u_clara_marcus')).toBe(true);
    expect(branchSets.activeUnionIds.has('u_celeste_david')).toBe(true);
    // Collateral aunt branch in tier above excluded -> dimmed gracefully to ~30% opacity
    expect(branchSets.activePersonIds.has('p_marguerite')).toBe(false);

    const ancestorBranch = computeActiveBranchSets(sample, 'p_henri');
    expect(ancestorBranch.activePersonIds.has('p_eleanor')).toBe(true);
    expect(ancestorBranch.activePersonIds.has('p_naomi')).toBe(true);
    expect(ancestorBranch.activePersonIds.has('p_david')).toBe(true);
    expect(ancestorBranch.activePersonIds.has('p_marcus')).toBe(true);
    expect(ancestorBranch.activePersonIds.has('p_elena')).toBe(true);
    expect(ancestorBranch.activePersonIds.has('p_amara')).toBe(true);
    expect(ancestorBranch.activeUnionIds.has('u_sebastian_elena')).toBe(true);
    expect(ancestorBranch.activeUnionIds.has('u_sebastian_amara')).toBe(true);
    expect(ancestorBranch.activePersonIds.has('p_thomas')).toBe(false);
    expect(ancestorBranch.activePersonIds.has('p_beatrice')).toBe(false);
    expect(ancestorBranch.activeUnionIds.has('u_thomas_beatrice')).toBe(false);

    const ancestorDirectSubgraph = computeVisibleSubgraph(sample, 'lineage', 'p_henri', new Set());
    expect(ancestorDirectSubgraph.visiblePersonIds.has('p_eleanor')).toBe(true);
    expect(ancestorDirectSubgraph.visiblePersonIds.has('p_naomi')).toBe(true);
    expect(ancestorDirectSubgraph.visiblePersonIds.has('p_marcus')).toBe(true);
    expect(ancestorDirectSubgraph.visiblePersonIds.has('p_david')).toBe(true);
    expect(ancestorDirectSubgraph.visiblePersonIds.has('p_thomas')).toBe(false);

    // Selecting Eleanor includes Eleanor's ancestors (Thomas & Beatrice), spouse Lucien & descendants,
    // while strictly excluding Lucien's ancestral line (Henri & Claire) and sibling Marguerite
    const eleanorBranch = computeActiveBranchSets(sample, 'p_eleanor');
    expect(eleanorBranch.activePersonIds.has('p_eleanor')).toBe(true);
    expect(eleanorBranch.activePersonIds.has('p_thomas')).toBe(true);
    expect(eleanorBranch.activePersonIds.has('p_beatrice')).toBe(true);
    expect(eleanorBranch.activeUnionIds.has('u_thomas_beatrice')).toBe(true);
    expect(eleanorBranch.activePersonIds.has('p_lucien')).toBe(true);
    expect(eleanorBranch.activePersonIds.has('p_julian')).toBe(true);
    expect(eleanorBranch.activePersonIds.has('p_celeste')).toBe(true);
    expect(eleanorBranch.activePersonIds.has('p_henri')).toBe(false);
    expect(eleanorBranch.activePersonIds.has('p_claire')).toBe(false);
    expect(eleanorBranch.activeUnionIds.has('u_henri_claire')).toBe(false);
    expect(eleanorBranch.activePersonIds.has('p_marguerite')).toBe(false);

    // Selecting Elena includes spouse Sebastian & shared child Théo, excluding Sebastian's ancestors & second marriage
    const elenaBranch = computeActiveBranchSets(sample, 'p_elena');
    expect(elenaBranch.activePersonIds.has('p_elena')).toBe(true);
    expect(elenaBranch.activePersonIds.has('p_sebastian')).toBe(true);
    expect(elenaBranch.activePersonIds.has('p_theo')).toBe(true);
    expect(elenaBranch.activePersonIds.has('p_julian')).toBe(false);
    expect(elenaBranch.activePersonIds.has('p_linnea')).toBe(false);
    expect(elenaBranch.activePersonIds.has('p_amara')).toBe(false);

    const normMid = distanceToZoomNormalized(15);
    expect(zoomNormalizedToDistance(normMid)).toBeCloseTo(15, 5);

    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.2, 200);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const projScreen = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const frustum = new THREE.Frustum().setFromProjectionMatrix(projScreen);

    const visibleIds = computeFrustumVisibleIds(frustum, [
      { id: 'center_node', x: 0, y: 0, z: 0 },
      { id: 'far_offscreen_node', x: 180, y: 0, z: 0 },
    ]);
    expect(visibleIds.has('center_node')).toBe(true);
    expect(visibleIds.has('far_offscreen_node')).toBe(false);
  });

  it('locates profiles within 3 generations via combined Individual + Father name search in EN & TA', () => {
    const sample = createSampleHeirloomArchive();
    // Direct father (Gen 1)
    const gen1 = searchProfilesByIndividualAndFather(sample, 'Clara', 'Julian', 3);
    expect(gen1.map((m) => m.person.id)).toContain('p_clara');
    expect(gen1[0].matchedGenerationDepth).toBe(1);

    // Paternal grandfather (Gen 2) and great-grandfather (Gen 3)
    const gen2 = searchProfilesByIndividualAndFather(sample, 'Clara', 'Lucien', 3);
    expect(gen2.map((m) => m.person.id)).toContain('p_clara');
    expect(gen2[0].matchedGenerationDepth).toBe(2);

    // Great-grandfather (Gen 3 above Clara: Clara -> Julian -> Eleanor -> Thomas Alden Vance)
    const gen3 = searchProfilesByIndividualAndFather(sample, 'Clara', 'Thomas Alden', 3);
    expect(gen3.map((m) => m.person.id)).toContain('p_clara');
    expect(gen3[0].matchedGenerationDepth).toBe(3);

    // Thomas Alden Vance is 4 generations above Milo -> must NOT match within 3 generations
    const gen4Excluded = searchProfilesByIndividualAndFather(sample, 'Milo', 'Thomas Alden', 3);
    expect(gen4Excluded).toHaveLength(0);

    // Lucien IS 3 generations above Théo (Sebastian -> Julian -> Lucien) -> MUST match
    const gen3Theo = searchProfilesByIndividualAndFather(sample, 'Théo', 'Lucien', 3);
    expect(gen3Theo.map((m) => m.person.id)).toContain('p_theo');
    expect(gen3Theo[0].matchedGenerationDepth).toBe(3);

    // Combined Tamil script search across 3 generations
    const tamil = createTamilSampleArchive();
    const taGen3 = searchProfilesByIndividualAndFather(tamil, 'தமிழினி', 'வேலன்', 3);
    expect(taGen3.map((m) => m.person.id)).toContain('tp_thamizhini');
    expect(taGen3[0].matchedGenerationDepth).toBe(3);
  });

  it('enforces absolute Admin supremacy, strict member isolation, private phone vault, and union deletion', async () => {
    const admin: UserSession = {
      mobileE164: '+919840000001',
      displayName: 'Admin',
      role: 'admin',
      verifiedAt: Date.now(),
    };
    const memberA: UserSession = {
      mobileE164: '+919840000010',
      displayName: 'Member A',
      role: 'member',
      verifiedAt: Date.now(),
    };
    const memberB: UserSession = {
      mobileE164: '+919840000020',
      displayName: 'Member B',
      role: 'member',
      verifiedAt: Date.now(),
    };

    let archive = createSampleHeirloomArchive(admin.mobileE164);
    const added = addChild(archive, 'p_clara', makeDraft('Kavin Albright', 2020), undefined, memberA.mobileE164);
    archive = added.archive;
    const kavin = archive.people[added.personId];
    const julianUnion = archive.unions['u_julian_naomi'];

    // Admin supremacy across people, unions & archive settings
    expect(canEditPerson(admin, kavin)).toBe(true);
    expect(canDeletePerson(admin, kavin)).toBe(true);
    expect(canEditUnion(admin, julianUnion)).toBe(true);
    expect(canDeleteUnion(admin, julianUnion)).toBe(true);
    expect(canManageArchiveSettings(admin)).toBe(true);

    // Regular member blocked from non-self entries, unions & archive settings
    expect(canEditUnion(memberA, julianUnion)).toBe(false);
    expect(canDeleteUnion(memberA, julianUnion)).toBe(false);
    expect(canManageArchiveSettings(memberA)).toBe(false);
    expect(() =>
      createPendingSubmission({
        archive,
        session: memberA,
        action: 'update-union',
        summary: 'Unauthorized union edit',
        payload: { targetUnionId: 'u_julian_naomi', unionDraft: { kind: 'partnership' } },
      }),
    ).toThrow(/Access denied/i);

    const withoutUnion = deleteUnion(archive, 'u_julian_naomi');
    expect(withoutUnion.unions['u_julian_naomi']).toBeUndefined();
    expect(withoutUnion.people['p_clara'].parentUnionId).toBeUndefined();
    expect(withoutUnion.people['p_julian'].unionIds).not.toContain('u_julian_naomi');

    const phoneRec: PrivatePhoneRecord = {
      personId: kavin.id,
      phoneE164: memberA.mobileE164,
      ownerMobile: memberA.mobileE164,
      updatedAt: Date.now(),
    };

    expect(canAccessPrivatePhone(null, kavin, phoneRec)).toBe(false);
    expect(canAccessPrivatePhone(memberB, kavin, phoneRec)).toBe(false);
    expect(canAccessPrivatePhone(memberA, kavin, phoneRec)).toBe(true);
    expect(canAccessPrivatePhone(admin, kavin, phoneRec)).toBe(true);
    expect(getPersonalOwnedPersonIds(archive, memberA)).toEqual([kavin.id]);
    expect(getPersonalOwnedPersonIds(archive, memberB)).toEqual([]);

    const received: string[] = [];
    const unregister = registerNotificationProtocol({
      protocolId: 'test-push',
      label: 'Test Push',
      sendNotification: async (evt) => {
        received.push(`${evt.kind}:${evt.title}`);
      },
    });
    await dispatchNotificationEvent({
      kind: 'submission-queued',
      title: 'Test Queue',
      body: 'Body',
    });
    unregister();
    expect(received).toEqual(['submission-queued:Test Queue']);
  });
});

describe('Date Chronology Validation, Real-Time Tamil Transliteration & Deletion Guardrails', () => {
  it('blocks passing years/dates earlier than birth year/date and allows equal or living states', () => {
    const invalidYear = validateBirthPassingChronology(
      { birthYear: 2000, isLiving: false, deathYear: 1988 },
      'en',
    );
    expect(invalidYear.valid).toBe(false);
    expect(invalidYear.code).toBe('passing-before-birth');

    const equalYear = validateBirthPassingChronology(
      { birthYear: 2000, isLiving: false, deathYear: 2000 },
      'en',
    );
    expect(equalYear.valid).toBe(true);

    const sameYearFullDateInvalid = validateBirthPassingChronology(
      {
        birthYear: 2000,
        birthDate: '12 October 2000',
        isLiving: false,
        deathYear: 2000,
        deathDate: '04 May 2000',
      },
      'en',
    );
    expect(sameYearFullDateInvalid.valid).toBe(false);

    const livingAllowed = validateBirthPassingChronology(
      { birthYear: 2000, isLiving: true, deathYear: 1988 },
      'en',
    );
    expect(livingAllowed.valid).toBe(true);

    const emptyPassingAllowed = validateBirthPassingChronology(
      { birthYear: 2000, isLiving: false, deathYear: undefined, deathDate: '' },
      'en',
    );
    expect(emptyPassingAllowed.valid).toBe(true);
  });

  it('produces real-time Google-style Tamil transliteration candidates for English phonetic words', () => {
    const alagumalai = getLocalTamilTransliterations('Alagumalai', 'birthPlace');
    expect(alagumalai).toContain('அழகுமலை');
    expect(alagumalai).toContain('அழகுமாலை');

    expect(getLocalTamilTransliterations('Madurai', 'birthPlace')).toContain('மதுரை');
    expect(getLocalTamilTransliterations('Chennai', 'birthPlace')).toContain('சென்னை');
    expect(getLocalTamilTransliterations('Ajithkumar', 'name')).toContain('அஜித்குமார்');
  });

  it('protects connected descendants and ancestral bridges while allowing leaf-node deletion', () => {
    const sample = createSampleHeirloomArchive();

    // Protected ancestor with descendants
    const henriElig = evaluatePersonDeletionEligibility(sample, 'p_henri');
    expect(henriElig.allowed).toBe(false);
    expect(henriElig.reasonCode).toBe('has-descendants');
    expect(henriElig.descendantCount).toBeGreaterThan(0);
    expect(() => deleteGuardedPerson(sample, 'p_henri')).toThrow(/Protected lineage node/i);

    // Protected linked ancestral bridge (childless node connecting parents above & spouse across)
    let bridgeArchive = createEmptyArchive('Bridge Test');
    const rootRes = addRootPerson(bridgeArchive, makeDraft('Alex', 1990));
    bridgeArchive = rootRes.archive;
    const parRes = addParents(
      bridgeArchive,
      rootRes.personId,
      makeDraft('Dad', 1960),
      makeDraft('Mom', 1962),
    );
    bridgeArchive = parRes.archive;
    const spRes = addSpouse(bridgeArchive, rootRes.personId, makeDraft('Bella', 1991));
    bridgeArchive = spRes.archive;

    const alexBridgeElig = evaluatePersonDeletionEligibility(bridgeArchive, rootRes.personId);
    expect(alexBridgeElig.allowed).toBe(false);
    expect(alexBridgeElig.reasonCode).toBe('bridges-lineage');

    // Terminal leaf spouse (no children, no separate parents) IS safe to delete
    const bellaElig = evaluatePersonDeletionEligibility(bridgeArchive, spRes.personId);
    expect(bellaElig.allowed).toBe(true);

    // Leaf child (p_milo, p_sora) IS safe to delete cleanly
    const miloElig = evaluatePersonDeletionEligibility(sample, 'p_milo');
    expect(miloElig.allowed).toBe(true);
    const afterLeafDelete = deleteGuardedPerson(sample, 'p_milo');
    expect(afterLeafDelete.archive.people['p_milo']).toBeUndefined();
  });

  it('rejects cross-lingual semantic/phonetic mismatches while validating all bilingual archives cleanly', () => {
    // Reject unrelated secondary entries in both Latin and Tamil scripts
    expect(validateCrossLingualPair('Alagumalai', 'Kamatchi', 'name', 'en').valid).toBe(false);
    expect(validateCrossLingualPair('Alagumalai', 'காமாட்சி', 'name', 'en').valid).toBe(false);
    expect(validateCrossLingualPair('Madurai', 'சென்னை', 'birthPlace', 'en').valid).toBe(false);
    expect(validateCrossLingualPair('Evergreen Cemetery', 'காமாட்சி', 'restingPlace', 'en').valid).toBe(false);
    expect(
      validateCrossLingualPair(
        'Alagumalai Henri Vance-Moreau',
        'ஜூலியன் ஹென்றி வான்ஸ்-மோரோ',
        'name',
        'en',
      ).valid,
    ).toBe(false);

    // Accept phonetic & dialect equivalents across Name, Birthplace, Resting Place
    expect(validateCrossLingualPair('Alagumalai', 'அழகுமலை', 'name', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Alagumalai', 'அழகுமாலை', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Coimbatore', 'கோயம்புத்தூர்', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Coimbatore', 'கோவை', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Trichy', 'திருச்சி', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Sriperumbudur', 'ஸ்ரீபெரும்புதூர்', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('AjithKumar', 'அஜித் குமார்', 'name', 'en').valid).toBe(true);
    expect(
      validateCrossLingualPair('Cimetière de Loyasse, Lyon', 'லோயாஸ் கல்லறை, லியோன்', 'restingPlace', 'en')
        .valid,
    ).toBe(true);

    // Draft-level check catches mismatch cleanly and clears when synchronized
    const mismatchedDraft = makeDraft('Alagumalai', 1988);
    mismatchedDraft.translations = { name: { en: 'Alagumalai', ta: 'காமாட்சி' } };
    const mismatchErrs = validatePersonDraftLinguisticSync(mismatchedDraft, undefined, 'en');
    expect(mismatchErrs.name?.valid).toBe(false);
    expect(mismatchErrs.name?.suggestedTamil).toBe('அழகுமலை');

    // Every seeded profile and union in both Western & Tamil sample archives must validate cleanly
    for (const sample of [createSampleHeirloomArchive(), createTamilSampleArchive()]) {
      for (const person of Object.values(sample.people)) {
        const draft: PersonDraft = {
          name: person.name,
          gender: person.gender,
          isLiving: person.isLiving,
          birthYear: person.birthYear,
          birthPlace: person.birthPlace,
          restingPlace: person.restingPlace,
          occupation: person.occupation,
          biography: person.biography,
          translations: person.translations,
        };
        const errs = validatePersonDraftLinguisticSync(draft, undefined, 'en');
        expect(errs).toEqual({});
      }
      for (const union of Object.values(sample.unions)) {
        const locErr = validateCrossLingualPair(
          union.translations?.location?.en ?? '',
          union.translations?.location?.ta ?? '',
          'location',
          'en',
        );
        expect(locErr.valid).toBe(true);
      }
    }
  });

  it('produces Google-grade Maravapatty transliterations and renders parentless sibling descendant subtrees cleanly', () => {
    const maravapatty = getLocalTamilTransliterations('Maravapatty', 'birthPlace');
    expect(maravapatty).toContain('மரவப்பட்டி');
    expect(maravapatty).toContain('மறவப்பட்டி');
    expect(maravapatty).toContain('மரவைப்பட்டி');
    expect(validateCrossLingualPair('Maravapatty', 'மரவப்பட்டி', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Maravapatty', 'மறவப்பட்டி', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Maravapatty', 'மரவைப்பட்டி', 'birthPlace', 'en').valid).toBe(true);
    expect(validateCrossLingualPair('Maravapatty', 'காமாட்சி', 'birthPlace', 'en').valid).toBe(false);

    // Parentless sibling creation + linking + multi-generation collateral descendant layout
    let archive = createEmptyArchive('Sibling Tree');
    const arun = addRootPerson(archive, makeDraft('Arun Kumar', 1960));
    archive = arun.archive;
    const meena = addSibling(archive, arun.personId, makeDraft('Meena Devi', 1963));
    archive = meena.archive;
    const velan = addRootPerson(archive, makeDraft('Velan Rajan', 1966));
    archive = velan.archive;
    archive = linkExistingSibling(archive, arun.personId, velan.personId).archive;

    // Add spouses, children & grandchildren downward under siblings
    const anitha = addSpouse(archive, arun.personId, makeDraft('Anitha Arun', 1964));
    archive = anitha.archive;
    const kavin = addChild(archive, arun.personId, makeDraft('Kavin Arun', 1988), anitha.unionId);
    archive = kavin.archive;
    const diya = addChild(archive, kavin.personId, makeDraft('Diya Kavin', 2015));
    archive = diya.archive;

    const suresh = addSpouse(archive, meena.personId, makeDraft('Suresh Babu', 1961));
    archive = suresh.archive;
    const karthik = addChild(archive, meena.personId, makeDraft('Karthik Suresh', 1990), suresh.unionId);
    archive = karthik.archive;
    const iniya = addChild(archive, karthik.personId, makeDraft('Iniya Karthik', 2018));
    archive = iniya.archive;

    const visibleComplete = computeVisibleSubgraph(archive, 'complete', arun.personId, new Set());
    const layout = computeLineageLayout(archive, visibleComplete);

    // All three parentless siblings share Generation 0 identically
    expect(layout.nodes[arun.personId].generation).toBe(0);
    expect(layout.nodes[meena.personId].generation).toBe(0);
    expect(layout.nodes[velan.personId].generation).toBe(0);
    expect(layout.nodes[arun.personId].position.y).toBeCloseTo(
      layout.nodes[meena.personId].position.y,
      4,
    );
    expect(layout.nodes[meena.personId].position.y).toBeCloseTo(
      layout.nodes[velan.personId].position.y,
      4,
    );

    // Downward children (Gen 1) & grandchildren (Gen 2) render progressively lower cleanly
    expect(layout.nodes[kavin.personId].generation).toBe(1);
    expect(layout.nodes[karthik.personId].generation).toBe(1);
    expect(layout.nodes[diya.personId].generation).toBe(2);
    expect(layout.nodes[iniya.personId].generation).toBe(2);
    expect(layout.nodes[kavin.personId].position.y).toBeLessThan(
      layout.nodes[arun.personId].position.y,
    );
    expect(layout.nodes[diya.personId].position.y).toBeLessThan(
      layout.nodes[kavin.personId].position.y,
    );

    // Parentless sibling bracket sits cleanly ABOVE Gen 0 cards' top spline anchor
    const sibBracket = layout.unions[arun.archive ? meena.unionId : meena.unionId];
    expect(sibBracket).toBeDefined();
    expect(sibBracket.claspPosition.y).toBeGreaterThan(layout.nodes[arun.personId].position.y + 1.24);
    expect(layout.bounds.maxY).toBeGreaterThanOrEqual(sibBracket.claspPosition.y);

    // Direct Lineage highlights sibling spouses, children AND grandchildren downward
    const activeSets = computeActiveBranchSets(archive, arun.personId);
    expect(activeSets.activePersonIds.has(meena.personId)).toBe(true);
    expect(activeSets.activePersonIds.has(velan.personId)).toBe(true);
    expect(activeSets.activePersonIds.has(suresh.personId)).toBe(true);
    expect(activeSets.activePersonIds.has(karthik.personId)).toBe(true);
    expect(activeSets.activePersonIds.has(iniya.personId)).toBe(true);
  });

  it('provides accurate semantic Tamil meanings and validation for Occupation and Biography without altering Name/Place rules', () => {
    // 1. Name and Place fields remain strictly phonetic and unchanged
    expect(validateCrossLingualPair('ALAGUMALAI', 'அழகுமலை', 'name', 'ta').valid).toBe(true);
    expect(validateCrossLingualPair('MARAVAPATTY', 'மறவபட்டி', 'birthPlace', 'ta').valid).toBe(true);
    expect(validateCrossLingualPair('ALAGUMALAI', 'காமாட்சி', 'name', 'ta').valid).toBe(false);
    expect(getSemanticTamilOptions('MARAVAPATTY', 'location')).toEqual([]);

    // 2. Semantic suggestions for Occupation & Biography return meaningful Tamil words (never phonetic 'சே'/'ஃபர்மிங்')
    expect(getSemanticTamilOptions('SEA', 'biography')[0]).toBe('கடல்');
    expect(getSemanticTamilOptions('FARMER', 'occupation')[0]).toBe('விவசாயி');
    expect(getSemanticTamilOptions('FARMING', 'occupation')[0]).toBe('விவசாயம்');

    // 3. Semantic pairs validate accurately (including inflected Tamil forms and full sentences)
    expect(validateCrossLingualPair('FARMING', 'விவசாயம்', 'occupation', 'ta').valid).toBe(true);
    expect(validateCrossLingualPair('FARMER', 'விவசாயி', 'occupation', 'ta').valid).toBe(true);
    expect(validateCrossLingualPair('FARMER', 'உழவர்', 'occupation', 'ta').valid).toBe(true);
    expect(validateCrossLingualPair('SEA', 'கடல்', 'biography', 'ta').valid).toBe(true);
    expect(
      validateCrossLingualPair(
        'Worked near the sea in farming',
        'கடலுக்கு அருகில் விவசாயத்தில் பணியாற்றினார்',
        'biography',
        'ta',
      ).valid,
    ).toBe(true);

    // 4. Semantic mismatches or untranslated ASCII suggest true Tamil meanings in Sync pill
    const seaAscii = validateCrossLingualPair('SEA', 'KADAL', 'biography', 'ta');
    expect(seaAscii.valid).toBe(false);
    expect(seaAscii.suggestedTamil).toBe('கடல்');

    const seaWrongMeaning = validateCrossLingualPair('SEA', 'விவசாயம்', 'biography', 'ta');
    expect(seaWrongMeaning.valid).toBe(false);
    expect(seaWrongMeaning.suggestedTamil).toBe('கடல்');

    const farmingWrong = validateCrossLingualPair('FARMING', 'மருத்துவர்', 'occupation', 'ta');
    expect(farmingWrong.valid).toBe(false);
    expect(farmingWrong.suggestedTamil).toBe('விவசாயம்');

    // 5. Bidirectional translation modularity and reversibility
    expect(translateEnglishToTamil('Software Engineer', 'occupation')).toBe('மென்பொருள் பொறியாளர்');
    expect(translateTamilToEnglish('மென்பொருள் பொறியாளர்', 'occupation')).toBe('Software Engineer');
    expect(translateEnglishToTamil('Canada', 'location')).toBe('கனடா');
    expect(translateTamilToEnglish('கனடா', 'location')).toBe('Canada');
    expect(translateEnglishToTamil('Montreal, Canada', 'location')).toBe('மான்ட்ரியல், கனடா');
    expect(translateTamilToEnglish('சுரேந்திரன்', 'name')).toBe('Surendhiran');

    // 6. Commit English spelling preservation (e.g. "Adam" committed to "ஆடம்" stays "Adam", not "Aatam")
    expect(resolveCommittedEnglishWord('ஆடம்', 'Adam', 'name')).toBe('Adam');
    expect(resolveCommittedEnglishWord('ஆடம்', 'adam', 'name')).toBe('Adam');
    expect(resolveCommittedEnglishWord('கனடா', 'canada', 'location')).toBe('Canada');
    expect(resolveCommittedEnglishWord('மென்பொருள்', 'software', 'occupation')).toBe('Software');
  });

  it('enforces DRM shortcut detection, strict Tamil Unicode whitelisting, and Family Representative scoped approval without deletion rights', () => {
    // 1. DRM capture shortcut detection
    expect(
      isCaptureShortcutEvent({ key: 'PrintScreen', code: 'PrintScreen', metaKey: false, ctrlKey: false, shiftKey: false, keyCode: 44 }),
    ).toBe('printscreen');
    expect(
      isCaptureShortcutEvent({ key: 'S', code: 'KeyS', metaKey: true, ctrlKey: false, shiftKey: true, keyCode: 83 }),
    ).toBe('capture-shortcut');
    expect(
      isCaptureShortcutEvent({ key: '4', code: 'Digit4', metaKey: true, ctrlKey: false, shiftKey: true, keyCode: 52 }),
    ).toBe('capture-shortcut');
    expect(
      isCaptureShortcutEvent({ key: 'p', code: 'KeyP', metaKey: false, ctrlKey: true, shiftKey: false, keyCode: 80 }),
    ).toBe('print');
    expect(
      isCaptureShortcutEvent({ key: 'a', code: 'KeyA', metaKey: false, ctrlKey: false, shiftKey: false, keyCode: 65 }),
    ).toBeNull();

    // 2. Strict Tamil Unicode script whitelisting
    const pureTa = whitelistUnicodeTamil('அழகுமலை 1950');
    expect(pureTa).toEqual({ value: 'அழகுமலை 1950', hadDisallowedLatin: false });
    const strippedMixed = whitelistUnicodeTamil('அழகுமலை Alagu');
    expect(strippedMixed).toEqual({ value: 'அழகுமலை ', hadDisallowedLatin: true });
    const pureLatin = whitelistUnicodeTamil('Kamatchi');
    expect(pureLatin).toEqual({ value: '', hadDisallowedLatin: true });

    // 3. Family Representative hierarchical designation & branch-scoped authorization
    const adminSession: UserSession = {
      mobileE164: '+919840000001',
      displayName: 'Admin',
      role: 'admin',
      verifiedAt: Date.now(),
    };
    const memberSession: UserSession = {
      mobileE164: '+919840099999',
      displayName: 'Member',
      role: 'member',
      verifiedAt: Date.now(),
    };

    const sample = createSampleHeirloomArchive('+919840000001');
    const extDraft: PersonDraft = {
      ...makeDraft('Kaveri Velan', 1978),
      isExternalFamily: true,
      representativeMobile: '+919840077777',
      representativeName: 'Velan Rep',
    };
    const extSpouseRes = addSpouse(sample, 'p_julian', extDraft, { kind: 'marriage' }, undefined, adminSession.mobileE164);
    let archive = extSpouseRes.archive;
    const extRootId = extSpouseRes.personId;

    const rawRepSession: UserSession = {
      mobileE164: '+919840077777',
      displayName: 'Velan Rep',
      role: 'member',
      verifiedAt: Date.now(),
    };
    const effectiveRepRole = resolveEffectiveUserRole(rawRepSession, archive);
    expect(effectiveRepRole).toBe('representative');
    const repSession: UserSession = { ...rawRepSession, role: effectiveRepRole };

    expect(canDesignateRepresentative(adminSession)).toBe(true);
    expect(canDesignateRepresentative(repSession)).toBe(false);
    expect(canManageArchiveSettings(repSession)).toBe(false);
    expect(canImmediateDeleteConfirmed(repSession)).toBe(false);

    const rootIds = getRepresentativeRootIds(archive, repSession.mobileE164);
    expect(rootIds).toContain(extRootId);
    const scope = getRepresentativeScopedIds(repSession, archive);
    expect(scope.has(extRootId)).toBe(true);
    // Primary community bloodline nodes stay strictly outside Representative's branch scope
    expect(scope.has('p_lucien')).toBe(false);
    expect(scope.has('p_claire')).toBe(false);
    expect(computeRepresentativeBranchScope(archive, rootIds).has('p_julian')).toBe(false);

    // Member adds extended relative inside Representative's branch (parents of Kaveri Velan)
    const branchAddSub = createPendingSubmission({
      archive,
      session: memberSession,
      action: 'add-parents',
      summary: 'Add parents of Kaveri Velan',
      payload: {
        targetPersonId: extRootId,
        primaryDraft: makeDraft('Velan Natarajan', 1948),
      },
    });
    expect(canApproveSubmissionForArchive(repSession, archive, branchAddSub)).toBe(true);
    const approvedBranch = applySubmissionToArchive(archive, branchAddSub, repSession);
    archive = approvedBranch.archive;
    const addedFatherId = approvedBranch.focusPersonId!;
    expect(archive.people[addedFatherId]?.name).toBe('Velan Natarajan');

    // Member tries to submit an edit/addition targeting primary bloodline node (Claire Moreau) -> Rep DENIED!
    const primaryBranchSub = createPendingSubmission({
      archive,
      session: memberSession,
      action: 'add-child',
      summary: 'Add child of Claire Moreau',
      payload: {
        targetPersonId: 'p_claire',
        primaryDraft: makeDraft('Lucas Moreau', 2001),
      },
    });
    expect(canApproveSubmissionForArchive(repSession, archive, primaryBranchSub)).toBe(false);
    expect(() => applySubmissionToArchive(archive, primaryBranchSub, repSession)).toThrow(/Administrator/i);

    // Deletion Prohibition: Representative CANNOT approve deletions or delete any branch record!
    const memberExtChildSub = createPendingSubmission({
      archive,
      session: memberSession,
      action: 'add-child',
      summary: 'Add child of Velan Natarajan',
      payload: {
        targetPersonId: addedFatherId,
        primaryDraft: makeDraft('Sundar Velan', 1982),
      },
    });
    const addedChildRes = applySubmissionToArchive(archive, memberExtChildSub, repSession);
    archive = addedChildRes.archive;
    const childId = addedChildRes.focusPersonId!;
    const childNode = archive.people[childId]!;

    expect(canDeletePerson(repSession, childNode)).toBe(false);
    expect(canDeleteUnion(repSession, archive.unions[childNode.unionIds[0] ?? ''])).toBe(false);

    const deleteReq = createPendingSubmission({
      archive,
      session: memberSession,
      action: 'delete-person',
      summary: 'Delete Sundar Velan',
      payload: { targetPersonId: childId },
    });
    expect(canApproveSubmissionForArchive(repSession, archive, deleteReq)).toBe(false);
    expect(() => applySubmissionToArchive(archive, deleteReq, repSession)).toThrow(/deletion/i);

    // Admin Settings automated dependency guard still protects parent node with descendants even for Admin
    const fatherEligibility = evaluatePersonDeletionEligibility(archive, addedFatherId);
    expect(fatherEligibility.allowed).toBe(false);
  });

  it('enforces Tiered 3D Node Interaction Mechanics (Click 1 = 45%, Click 2 = 76%, Click 3 = Modal) and 45% State Isolation', () => {
    // Exact 45% & 76% zoom percentages roundtrip cleanly with HUD percentage readout
    const d45 = zoomNormalizedToDistance(TIER1_FOCUS_ZOOM_NORMALIZED);
    const d76 = zoomNormalizedToDistance(TIER2_PORTRAIT_ZOOM_NORMALIZED);
    expect(Math.round(distanceToZoomNormalized(d45) * 100)).toBe(45);
    expect(Math.round(distanceToZoomNormalized(d76) * 100)).toBe(76);
    expect(d45).toBeGreaterThan(d76);

    // 1. First Click (Overview -> Node A portrait): focuses Node A at 45% zoom (Stage 1)
    const click1 = resolveTieredSceneClick({
      hitType: 'person',
      personId: 'p_julian',
      tieredStage: 0,
      tieredTargetPersonId: null,
      focusedPersonId: undefined,
      isOverviewAutoZoomActive: true,
    });
    expect(click1).toEqual({
      action: 'zoom-stage-1',
      personId: 'p_julian',
      nextStage: 1,
      nextTargetPersonId: 'p_julian',
      zoomNormalized: 0.45,
    });

    // 2. Interactive Switching & Label Clicks while at 45% zoom (Stage 1):
    // 2a. Clicking text label on same node zooms to Stage 2 just like clicking the portrait
    expect(
      resolveTieredSceneClick({
        hitType: 'label',
        personId: 'p_julian',
        tieredStage: 1,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
      }).action,
    ).toBe('zoom-stage-2');

    // 2b. Clicking connecting line or union clasp preserves Stage 1 state
    expect(
      resolveTieredSceneClick({
        hitType: 'connector',
        tieredStage: 1,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
      }).action,
    ).toBe('preserve-state');
    expect(
      resolveTieredSceneClick({
        hitType: 'union',
        tieredStage: 1,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
      }).action,
    ).toBe('preserve-state');

    // 2c. Clicking a DIFFERENT node (e.g. spouse/adjacent banner) while at 45% zoom switches focus to that node
    expect(
      resolveTieredSceneClick({
        hitType: 'person',
        personId: 'p_naomi',
        tieredStage: 1,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
      }),
    ).toEqual({
      action: 'zoom-stage-1',
      personId: 'p_naomi',
      nextStage: 1,
      nextTargetPersonId: 'p_naomi',
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    });
    expect(
      resolveTieredSceneClick({
        hitType: 'label',
        personId: 'p_naomi',
        tieredStage: 1,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
      }).action,
    ).toBe('zoom-stage-1');

    // 2d. Empty space step-down & full zoom-out shortcut (never zooms when already at full zoom-out):
    expect(
      resolveTieredSceneClick({
        hitType: 'empty',
        tieredStage: 2,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.76,
      }),
    ).toEqual({
      action: 'step-down-stage-1',
      personId: 'p_julian',
      nextStage: 1,
      nextTargetPersonId: 'p_julian',
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    });
    // - At 76%, clicking text labels opens modal for the focused node; clicking connecting lines preserves state
    expect(
      resolveTieredSceneClick({
        hitType: 'label',
        personId: 'p_julian',
        tieredStage: 2,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.76,
      }).action,
    ).toBe('open-modal');
    expect(
      resolveTieredSceneClick({
        hitType: 'connector',
        tieredStage: 2,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.76,
      }).action,
    ).toBe('preserve-state');
    // - At 45% (Stage 1), clicking empty space closes focus & zooms out to full overview
    expect(
      resolveTieredSceneClick({
        hitType: 'empty',
        tieredStage: 1,
        tieredTargetPersonId: 'p_julian',
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.45,
      }),
    ).toEqual({
      action: 'reset-overview',
      nextStage: 0,
      nextTargetPersonId: null,
    });
    // - Manual ~76% zoom on focused node steps down to 45% on empty click
    expect(
      resolveTieredSceneClick({
        hitType: 'empty',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.76,
      }).action,
    ).toBe('step-down-stage-1');
    // - Already at full zoom-out (zoomPct < 30): empty space click only clears focus without zooming
    expect(
      resolveTieredSceneClick({
        hitType: 'empty',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.05,
      }).action,
    ).toBe('clear-focus');
    // - Clicking empty canvas in Overview still clears focus cleanly
    expect(
      resolveTieredSceneClick({
        hitType: 'empty',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: true,
        currentZoomNormalized: 0.13,
      }).action,
    ).toBe('clear-focus');

    // 3. Second Click (Same Node at Stage 1): increments zoom to exactly 76% (Stage 2)
    const click2 = resolveTieredSceneClick({
      hitType: 'person',
      personId: 'p_julian',
      tieredStage: 1,
      tieredTargetPersonId: 'p_julian',
      focusedPersonId: 'p_julian',
      isOverviewAutoZoomActive: false,
    });
    expect(click2).toEqual({
      action: 'zoom-stage-2',
      personId: 'p_julian',
      nextStage: 2,
      nextTargetPersonId: 'p_julian',
      zoomNormalized: 0.76,
    });

    // 4. Third Click (Same Node at Stage 2): opens Individual Chronicle display modal
    const click3 = resolveTieredSceneClick({
      hitType: 'person',
      personId: 'p_julian',
      tieredStage: 2,
      tieredTargetPersonId: 'p_julian',
      focusedPersonId: 'p_julian',
      isOverviewAutoZoomActive: false,
    });
    expect(click3).toEqual({
      action: 'open-modal',
      personId: 'p_julian',
      nextStage: 2,
      nextTargetPersonId: 'p_julian',
    });

    // 5. Consistent Node-Centered Focus (even after manual pan/zoom):
    // - Clicking any node smoothly centers camera onto that node's coordinates
    expect(
      resolveTieredSceneClick({
        hitType: 'person',
        personId: 'p_naomi',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: undefined,
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.45,
      }).action,
    ).toBe('zoom-stage-1');

    // - After moving/panning at 45% (or < 76%), clicking the SAME focused node MUST NOT open modal;
    //   below 45% steps to 45%, 45%-75% steps to 76%, and only >= 76% opens Chronicle modal.
    expect(
      resolveTieredSceneClick({
        hitType: 'person',
        personId: 'p_julian',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.30,
      }).action,
    ).toBe('zoom-stage-1');

    expect(
      resolveTieredSceneClick({
        hitType: 'person',
        personId: 'p_julian',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.45,
      }).action,
    ).toBe('zoom-stage-2');

    expect(
      resolveTieredSceneClick({
        hitType: 'person',
        personId: 'p_julian',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.65,
      }).action,
    ).toBe('zoom-stage-2');

    expect(
      resolveTieredSceneClick({
        hitType: 'person',
        personId: 'p_julian',
        tieredStage: 0,
        tieredTargetPersonId: null,
        focusedPersonId: 'p_julian',
        isOverviewAutoZoomActive: false,
        currentZoomNormalized: 0.76,
      }).action,
    ).toBe('open-modal');
  });

  it('allows Admin Override deletion of connected nodes and logs every deletion to archive.deletedPeople', () => {
    const archive = createSampleHeirloomArchive('+919840000001');
    // Standard guarded delete still blocks connected ancestor without Admin Override
    expect(() => deleteGuardedPerson(archive, 'p_henri')).toThrow(/Protected/i);

    // Admin Override removes connected node p_henri cleanly while preserving surviving descendants
    const deletedRes = deleteGuardedPerson(archive, 'p_henri', {
      allowConnectedOverride: true,
      deletedByMobile: '+919840000001',
    });
    expect(deletedRes.archive.people['p_henri']).toBeUndefined();
    expect(deletedRes.archive.people['p_lucien']).toBeDefined();
    expect(deletedRes.archive.people['p_julian']).toBeDefined();
    expect(deletedRes.archive.deletedPeople).toHaveLength(1);
    expect(deletedRes.archive.deletedPeople?.[0]).toMatchObject({
      id: 'p_henri',
      name: 'Henri Moreau',
      deletedByMobile: '+919840000001',
      hadConnectedDescendants: true,
    });
    expect(deletedRes.archive.deletedPeople?.[0]?.descendantCount).toBeGreaterThan(0);
  });

  it('handles missing entry sound files and mute toggles silently without throwing errors', async () => {
    await expect(initAndPlayEntrySound()).resolves.toBeUndefined();
    const state = getEntrySoundState();
    expect(state.hasSound).toBe(false);
    expect(state.playing).toBe(false);
    await expect(toggleEntrySoundMute()).resolves.toBe(true);
    expect(() => clearCustomEntrySound()).not.toThrow();
  });

  it('enforces node-centric spacebar states, manual zoom rotation lock, preserved pitch, and full-extents reset', () => {
    // 1. Sequential Spacebar states:
    // State 1 (Single Press) with selected node -> immediate node focus
    const press1 = resolveSpacebarAction({
      hasFocusedPerson: true,
      nowMs: 1000,
      lastSpacePressMs: 0,
    });
    expect(press1.action).toBe('focus-node');
    expect(press1.nextLastSpacePressMs).toBe(1000);

    // State 2 (Double Press within window) -> unlock overview reset
    const press2 = resolveSpacebarAction({
      hasFocusedPerson: true,
      nowMs: 1220,
      lastSpacePressMs: press1.nextLastSpacePressMs,
    });
    expect(press2.action).toBe('reset-overview');
    expect(press2.nextLastSpacePressMs).toBe(0);

    // State 2 (Second Press after delay while already focused by Spacebar) -> unlock overview reset
    const press2Delayed = resolveSpacebarAction({
      hasFocusedPerson: true,
      nowMs: 3500,
      lastSpacePressMs: 1000,
      isAlreadyFocusedBySpacebar: true,
    });
    expect(press2Delayed.action).toBe('reset-overview');
    expect(press2Delayed.nextLastSpacePressMs).toBe(0);

    // Press after window expires on a fresh selection -> State 1 again
    const pressAfterDelay = resolveSpacebarAction({
      hasFocusedPerson: true,
      nowMs: 2000,
      lastSpacePressMs: 1000,
      isAlreadyFocusedBySpacebar: false,
    });
    expect(pressAfterDelay.action).toBe('focus-node');

    // Straight flat layout: z === 0 and x === flatX (no 3D arc curve or overlap)
    const sample = createSampleHeirloomArchive();
    const visibleAll = computeVisibleSubgraph(sample, 'complete', 'p_julian', new Set());
    const straightLayout = computeLineageLayout(sample, visibleAll);
    for (const node of Object.values(straightLayout.nodes)) {
      expect(node.position.z).toBe(0);
      expect(node.position.x).toBeCloseTo(node.flatX, 5);
    }

    // Intelligent collapse: computeFocusedChainIds keeps direct chain & immediate siblings,
    // collapsing unrelated sibling descendants (e.g., Clara's child Milo when focusing Julian, or Sebastian's children when focusing Clara)
    const claraChain = computeFocusedChainIds(sample, 'p_clara');
    expect(claraChain.has('p_clara')).toBe(true);
    expect(claraChain.has('p_julian')).toBe(true);
    expect(claraChain.has('p_naomi')).toBe(true);
    expect(claraChain.has('p_marcus')).toBe(true);
    expect(claraChain.has('p_milo')).toBe(true);
    expect(claraChain.has('p_sebastian')).toBe(true); // immediate sibling
    expect(claraChain.has('p_theo')).toBe(false); // sibling's child collapsed
    expect(claraChain.has('p_linnea')).toBe(false); // sibling's child collapsed

    // 5. Husband/wife complementary gender sync: setting one side to male sets spouse to female, and vice versa
    const julianUpdated = updatePersonProfile(
      sample,
      'p_julian',
      { name: sample.people['p_julian'].name, gender: 'female', isLiving: true },
      'admin',
    );
    const syncedToMaleSpouse = syncSpousesGender(julianUpdated, 'p_julian', 'female', 'admin');
    expect(syncedToMaleSpouse.people['p_julian'].gender).toBe('female');
    expect(syncedToMaleSpouse.people['p_naomi'].gender).toBe('male');

    const julianBackToMale = updatePersonProfile(
      syncedToMaleSpouse,
      'p_julian',
      { name: syncedToMaleSpouse.people['p_julian'].name, gender: 'male', isLiving: true },
      'admin',
    );
    const syncedBackToFemaleSpouse = syncSpousesGender(julianBackToMale, 'p_julian', 'male', 'admin');
    expect(syncedBackToFemaleSpouse.people['p_julian'].gender).toBe('male');
    expect(syncedBackToFemaleSpouse.people['p_naomi'].gender).toBe('female');

    // 6. Structured DD-MM-YYYY date mask & localized full-month display
    expect(formatDateMaskInput('19091949')).toBe('19-09-1949');
    expect(formatDateMaskInput('19abc09xyz1949')).toBe('19-09-1949');
    expect(formatDateMaskInput('1909')).toBe('19-09');
    expect(formatLocalizedFullDate('19-09-1949', 'en')).toBe('19 September 1949');
    expect(formatLocalizedFullDate('19-09-1949', 'ta')).toBe('19 செப்டம்பர் 1949');

    // No selected node -> overview reset
    const pressNoFocus = resolveSpacebarAction({
      hasFocusedPerson: false,
      nowMs: 3000,
      lastSpacePressMs: 0,
    });
    expect(pressNoFocus.action).toBe('reset-overview');

    // 2. Manual zoom / flat planar pan locks out 45-degree tilt and orbital rotation even at overview distances
    const manualZoomLimits = computeCameraLimitsForDistance(28, true, 16);
    expect(manualZoomLimits.mode).toBe('branch');
    expect(manualZoomLimits.rotationEnabled).toBe(false);
    expect(manualZoomLimits.maxAzimuth).toBe(0);

    // 3. Preserved pitch focus frames directly on node coordinates without altering pitch or azimuth
    const currentTarget = new THREE.Vector3(0, 0, 0);
    const currentSpherical = new THREE.Spherical(24, THREE.MathUtils.degToRad(68), THREE.MathUtils.degToRad(18));
    const currentCamPos = new THREE.Vector3().setFromSpherical(currentSpherical).add(currentTarget);
    const nodePos = { x: 12.5, y: -4.2, z: 0.72 };
    const pose = computePreservedPitchFocusPose(nodePos, currentCamPos, currentTarget, 12.2);

    expect(pose.target.x).toBeCloseTo(12.5, 5);
    expect(pose.target.y).toBeCloseTo(-4.2, 5);
    expect(pose.target.z).toBeCloseTo(0.72, 5);
    const resultSpherical = new THREE.Spherical().setFromVector3(pose.endPos.clone().sub(pose.target));
    expect(resultSpherical.radius).toBeCloseTo(12.2, 5);
    expect(resultSpherical.phi).toBeCloseTo(currentSpherical.phi, 5);
    expect(resultSpherical.theta).toBeCloseTo(currentSpherical.theta, 5);

    // 4. Full extents zoom-out expands beyond 32.0 for wide trees and ensures full visibility
    const smallTreeDist = computeFullExtentsDistance(
      { minX: -5, maxX: 5, minY: -3, maxY: 3 },
      34,
      16 / 9,
      false,
      false,
    );
    expect(smallTreeDist).toBeGreaterThanOrEqual(32);

    const wideTreeDist = computeFullExtentsDistance(
      { minX: -30, maxX: 30, minY: -12, maxY: 12 },
      34,
      16 / 9,
      true,
      false,
    );
    expect(wideTreeDist).toBeGreaterThan(smallTreeDist);
    expect(wideTreeDist).toBeGreaterThan(50);
  });
});
