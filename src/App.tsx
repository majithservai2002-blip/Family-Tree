import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ClipboardCheck,
  Compass,
  Languages,
  Phone,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AdminOverviewColumn } from './components/AdminOverviewColumn';
import { CameraNavigator } from './components/CameraNavigator';
import { DossierDrawer } from './components/DossierDrawer';
import type {
  EditorModalMode,
  PersonEditorSubmission,
} from './components/PersonEditorModal';

const AdminSettingsModal = lazy(() =>
  import('./components/AdminSettingsModal').then((m) => ({ default: m.AdminSettingsModal })),
);
const ArchiveMenuModal = lazy(() =>
  import('./components/ArchiveMenuModal').then((m) => ({ default: m.ArchiveMenuModal })),
);
const AuthGateModal = lazy(() =>
  import('./components/AuthGateModal').then((m) => ({ default: m.AuthGateModal })),
);
const DirectoryModal = lazy(() =>
  import('./components/DirectoryModal').then((m) => ({ default: m.DirectoryModal })),
);
const PersonEditorModal = lazy(() =>
  import('./components/PersonEditorModal').then((m) => ({ default: m.PersonEditorModal })),
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal })),
);
const ReviewQueueModal = lazy(() =>
  import('./components/ReviewQueueModal').then((m) => ({ default: m.ReviewQueueModal })),
);
const UnionEditorModal = lazy(() =>
  import('./components/UnionEditorModal').then((m) => ({ default: m.UnionEditorModal })),
);
import { subscribeNotificationEvents } from './core/updateHooks';
import {
  createSampleHeirloomArchive,
  createTamilSampleArchive,
} from './data/seedLineage';
import { computeLineageLayout } from './engine/layout3d';
import {
  addChild,
  addParents,
  addRootPerson,
  addSibling,
  addSpouse,
  computeFocusedChainIds,
  computeLineageSets,
  computeVisibleSubgraph,
  createEmptyArchive,
  deleteGuardedPerson,
  deleteUnion,
  expandNodeContext,
  formatFullName,
  formatShortDisplayName,
  getChildrenOf,
  getParentsOf,
  getSiblingsOf,
  getSpousesOf,
  linkExistingChild,
  linkExistingParent,
  linkExistingSibling,
  linkExistingSpouse,
  seedInitialRevealedIds,
  syncSpousesGender,
  updatePersonProfile,
  updateUnionDetails,
} from './engine/lineageGraph';
import {
  applySubmissionToArchive,
  canApproveSubmissionForArchive,
  canEditPerson,
  canEditUnion,
  canImmediateDeleteConfirmed,
  canManageArchiveSettings,
  canWithdrawPendingSubmission,
  createPendingSubmission,
  isAdminSession,
  resolveEffectiveUserRole,
} from './engine/rbac';
import { getTranslations } from './i18n/translations';
import {
  HeirloomScene,
  resolveSpacebarAction,
  TIER1_FOCUS_ZOOM_NORMALIZED,
  TIER2_PORTRAIT_ZOOM_NORMALIZED,
  type CameraHudState,
  type TieredInteractionStage,
} from './scene/HeirloomScene';
import { invalidatePersonTexture } from './scene/portraitTextures';
import {
  ScreenProtectionProvider,
  useScreenProtectionController,
} from './services/screenProtection';
import {
  getConfiguredAdminMobile,
  loadActiveSession,
  normalizeMobileE164,
  signOutSession,
} from './services/authService';
import {
  commitApprovedArchiveHybrid,
  enqueuePendingSubmissionHybrid,
  fetchPendingQueueHybrid,
  resolvePendingSubmissionHybrid,
  subscribeHybridSync,
  withdrawPendingSubmissionHybrid,
} from './services/hybridSync';
import {
  detectLanguage,
  enrichDraftWithBilingualTranslations,
  enrichUnionDraftWithBilingualTranslations,
  TRANSLATABLE_FIELDS,
  translatePersonFields,
  translateUnionFields,
} from './services/translationService';
import {
  deletePrivatePhone,
  loadActiveArchive,
  savePrivatePhone,
} from './storage/archiveDb';
import {
  getEntrySoundState,
  initAndPlayEntrySound,
  subscribeEntrySound,
  toggleEntrySoundMute,
} from './services/soundService';
import type {
  FamilyArchive,
  GenderCode,
  LanguageCode,
  PendingSubmission,
  PhotoReference,
  UnionDraft,
  UserSession,
  ViewMode,
} from './types/lineage';
import './App.css';

const INITIAL_CAMERA_STATE: CameraHudState = {
  distance: 20,
  minDistance: 4.2,
  maxDistance: 72,
  zoomNormalized: 0.45,
  mode: 'overview',
  tiltDegrees: 0,
  azimuthDegrees: 0,
};

interface CameraHudBridgeProps extends Omit<React.ComponentProps<typeof CameraNavigator>, 'cameraState'> {
  cameraStateRef: React.MutableRefObject<CameraHudState>;
  subscribeCameraState: (listener: (state: CameraHudState) => void) => () => void;
}

const CameraHudBridge: React.FC<CameraHudBridgeProps> = ({
  cameraStateRef,
  subscribeCameraState,
  ...rest
}) => {
  const [cameraState, setCameraState] = useState<CameraHudState>(INITIAL_CAMERA_STATE);
  useEffect(() => {
    setCameraState(cameraStateRef.current);
    return subscribeCameraState(setCameraState);
  }, [cameraStateRef, subscribeCameraState]);
  return <CameraNavigator cameraState={cameraState} {...rest} />;
};

const LANG_STORAGE_KEY = 'atelier_lineage_lang_v2';

function loadSavedLang(): LanguageCode {
  try {
    const val = localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'ta' ? 'ta' : 'en';
  } catch {
    return 'en';
  }
}

export function App() {
  const [lang, setLang] = useState<LanguageCode>(() => loadSavedLang());
  const t = useMemo(() => getTranslations(lang), [lang]);

  const [archive, setArchive] = useState<FamilyArchive | null>(null);
  const [session, setSession] = useState<UserSession | null>(() => loadActiveSession());
  const [submissions, setSubmissions] = useState<PendingSubmission[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>('progressive');
  const [focusedPersonId, setFocusedPersonId] = useState<string | undefined>(undefined);
  const [previousFocusId, setPreviousFocusId] = useState<string | undefined>(undefined);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [breadcrumbs, setBreadcrumbs] = useState<string[]>([]);
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [adminColumnCollapsed, setAdminColumnCollapsed] = useState(false);

  const [editorMode, setEditorMode] = useState<EditorModalMode | null>(null);
  const [profileModalPersonId, setProfileModalPersonId] = useState<string | null>(null);
  const [editingUnionId, setEditingUnionId] = useState<string | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [archiveMenuOpen, setArchiveMenuOpen] = useState(false);
  const [adminSettingsOpen, setAdminSettingsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | undefined>(undefined);
  const [reviewQueueOpen, setReviewQueueOpen] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [soundState, setSoundState] = useState(() => getEntrySoundState());
  const cameraStateRef = useRef<CameraHudState>(INITIAL_CAMERA_STATE);
  const cameraListenersRef = useRef<Set<(state: CameraHudState) => void>>(new Set());
  const subscribeCameraState = useCallback((listener: (state: CameraHudState) => void) => {
    cameraListenersRef.current.add(listener);
    return () => {
      cameraListenersRef.current.delete(listener);
    };
  }, []);

  const [toast, setToast] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);

  const effectiveRole = useMemo(
    () => resolveEffectiveUserRole(session, archive),
    [session, archive],
  );
  const effectiveSession: UserSession | null = useMemo(
    () => (session ? { ...session, role: effectiveRole } : null),
    [session, effectiveRole],
  );

  const showToast = useCallback((text: string, tone: 'error' | 'info' = 'error') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  const viewerLabel = effectiveSession
    ? `${effectiveSession.displayName} (${effectiveSession.mobileE164})`
    : 'Guest Reader';
  const drmEnabled = archive?.settings?.drmEnabled ?? true;
  const allowMemberSubmissions = archive?.settings?.allowMemberSubmissions ?? true;
  const allowGuestView = archive?.settings?.allowGuestView ?? true;
  const handleDrmAlert = useCallback(() => {
    showToast(t.drmPrintBlockedMsg, 'error');
  }, [showToast, t.drmPrintBlockedMsg]);
  const screenProtection = useScreenProtectionController(
    viewerLabel,
    handleDrmAlert,
    drmEnabled,
  );

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HeirloomScene | null>(null);
  const initialFramedRef = useRef(false);
  const pendingFitAllRef = useRef(false);
  const lastSpacePressMsRef = useRef<number>(0);
  const spacebarFocusedPersonRef = useRef<string | null>(null);

  useEffect(() => {
    sceneRef.current?.setPrivacyRedacted(screenProtection.redacted);
  }, [screenProtection.redacted]);

  // Fault-tolerant optional entry sound playback (runs silently if no sound file exists)
  useEffect(() => {
    const unsub = subscribeEntrySound(setSoundState);
    void initAndPlayEntrySound();
    return unsub;
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage failures
    }
  }, [lang]);

  // Listen to notification protocol events for future notification updates
  useEffect(() => {
    return subscribeNotificationEvents((evt) => {
      if (evt.kind === 'submission-approved' && session?.role === 'member') {
        showToast(`${evt.title}: ${evt.body}`, 'info');
      }
    });
  }, [session?.role, showToast]);

  // Hydrate initial archive & pending submissions queue from IndexedDB
  useEffect(() => {
    let active = true;
    void (async () => {
      let loaded: FamilyArchive | undefined;
      try {
        loaded = await loadActiveArchive();
      } catch {
        loaded = undefined;
      }
      if (!loaded) {
        loaded = createSampleHeirloomArchive(getConfiguredAdminMobile());
        try {
          await commitApprovedArchiveHybrid(loaded);
        } catch {
          // Safe fallback to in-memory
        }
      }
      if (!active) return;

      const startFocus = loaded.rootPersonId ?? Object.keys(loaded.people)[0];
      setArchive(loaded);
      setFocusedPersonId(startFocus);
      setRevealedIds(seedInitialRevealedIds(loaded, startFocus));
      setBreadcrumbs(startFocus ? [startFocus] : []);

      try {
        const queue = await fetchPendingQueueHybrid(loaded.id);
        if (active) setSubmissions(queue);
      } catch {
        // Queue optional fallback
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Automatically translate ALL names, locations, occupations & biographical data when toggling Tamil <-> English
  useEffect(() => {
    if (!archive) return;

    const needsTranslationForPerson = (person: FamilyArchive['people'][string]) =>
      TRANSLATABLE_FIELDS.some((field) => {
        if (person.translations?.[field]?.[lang]?.trim()) return false;
        const otherLang: LanguageCode = lang === 'ta' ? 'en' : 'ta';
        const otherExplicit = person.translations?.[field]?.[otherLang]?.trim();
        if (otherExplicit) return true;
        const scalar = field === 'name' ? person.name : person[field];
        return Boolean(scalar?.trim() && detectLanguage(scalar) !== lang);
      });

    const priorityIds = Array.from(
      new Set([
        ...(focusedPersonId ? [focusedPersonId] : []),
        ...Array.from(revealedIds),
        ...Object.keys(archive.people),
      ]),
    );
    const peopleToTranslate = priorityIds
      .map((id) => archive.people[id])
      .filter((p): p is NonNullable<typeof p> => Boolean(p && needsTranslationForPerson(p)));

    const unionsToTranslate = Object.values(archive.unions).filter((u) =>
      (['location', 'notes'] as const).some((field) => {
        if (u.translations?.[field]?.[lang]?.trim()) return false;
        const otherLang: LanguageCode = lang === 'ta' ? 'en' : 'ta';
        if (u.translations?.[field]?.[otherLang]?.trim()) return true;
        const raw = u[field];
        return Boolean(raw?.trim() && detectLanguage(raw) !== lang);
      }),
    );

    if (peopleToTranslate.length === 0 && unionsToTranslate.length === 0) return;

    let cancelled = false;
    const targetArchiveId = archive.id;

    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setTranslating(true);
      try {
        const BATCH_SIZE = 4;
        for (let i = 0; i < peopleToTranslate.length; i += BATCH_SIZE) {
          if (cancelled) return;
          const batch = peopleToTranslate.slice(i, i + BATCH_SIZE);
          const batchResults = await Promise.all(
            batch.map(async (person) => ({
              id: person.id,
              tx: await translatePersonFields(person, lang),
            })),
          );
          if (cancelled) return;

          setArchive((prev) => {
            if (!prev || prev.id !== targetArchiveId) return prev;
            const nextPeople = { ...prev.people };
            let changed = false;
            for (const { id, tx } of batchResults) {
              if (nextPeople[id]) {
                nextPeople[id] = { ...nextPeople[id], translations: tx };
                changed = true;
              }
            }
            if (!changed) return prev;
            const nextArchive = { ...prev, people: nextPeople };
            void commitApprovedArchiveHybrid(nextArchive);
            return nextArchive;
          });
        }

        if (!cancelled && unionsToTranslate.length > 0) {
          const unionResults = await Promise.all(
            unionsToTranslate.map(async (u) => ({
              id: u.id,
              tx: await translateUnionFields(u, lang),
            })),
          );
          if (cancelled) return;
          setArchive((prev) => {
            if (!prev || prev.id !== targetArchiveId) return prev;
            const nextUnions = { ...prev.unions };
            let changed = false;
            for (const { id, tx } of unionResults) {
              if (nextUnions[id]) {
                nextUnions[id] = { ...nextUnions[id], translations: tx };
                changed = true;
              }
            }
            if (!changed) return prev;
            const nextArchive = { ...prev, unions: nextUnions };
            void commitApprovedArchiveHybrid(nextArchive);
            return nextArchive;
          });
        }
      } finally {
        if (!cancelled) setTranslating(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [archive, focusedPersonId, lang, revealedIds]);

  // Cross-tab BroadcastChannel hybrid sync
  useEffect(() => {
    if (!archive) return;
    return subscribeHybridSync((evt) => {
      if (evt.archiveId !== archive.id) return;
      if (evt.type === 'archive-published') {
        void loadActiveArchive().then((fresh) => {
          if (fresh && fresh.id === archive.id) {
            setArchive(fresh);
          }
        });
      } else if (evt.type === 'submissions-updated') {
        void fetchPendingQueueHybrid(archive.id).then(setSubmissions);
      }
    });
  }, [archive]);

  const commitArchive = useCallback((next: FamilyArchive) => {
    setArchive(next);
    void commitApprovedArchiveHybrid(next);
  }, []);

  const visibleSubgraph = useMemo(() => {
    if (!archive) {
      return {
        visiblePersonIds: new Set<string>(),
        visibleUnionIds: new Set<string>(),
        hiddenAncestorCounts: new Map<string, number>(),
        hiddenDescendantCounts: new Map<string, number>(),
      };
    }
    return computeVisibleSubgraph(archive, viewMode, focusedPersonId, revealedIds);
  }, [archive, viewMode, focusedPersonId, revealedIds]);

  const layout = useMemo(() => {
    if (!archive) {
      return computeLineageLayout(createEmptyArchive(), visibleSubgraph);
    }
    return computeLineageLayout(archive, visibleSubgraph);
  }, [archive, visibleSubgraph]);

  const lineageSets = useMemo(() => {
    if (!archive) {
      return {
        ancestors: new Set<string>(),
        descendants: new Set<string>(),
        spouses: new Set<string>(),
        siblings: new Set<string>(),
        lineageUnions: new Set<string>(),
      };
    }
    return computeLineageSets(archive, focusedPersonId);
  }, [archive, focusedPersonId]);

  const navigateToPerson = useCallback(
    (personId: string, focusCamera = true) => {
      if (!archive || !archive.people[personId]) return;
      setFocusedPersonId((prev) => {
        if (prev && prev !== personId) {
          setPreviousFocusId(prev);
        }
        return personId;
      });
      setBreadcrumbs((prev) => {
        if (prev[prev.length - 1] === personId) return prev;
        const cleaned = prev.filter((id) => Boolean(archive.people[id]));
        return [...cleaned, personId].slice(-6);
      });
      spacebarFocusedPersonRef.current = null;
      if (viewMode === 'progressive') {
        setRevealedIds(computeFocusedChainIds(archive, personId));
      }
      if (focusCamera) {
        requestAnimationFrame(() => {
          sceneRef.current?.focusOnPerson(personId);
        });
      }
    },
    [archive, viewMode],
  );

  const promptAuth = useCallback(
    (notice?: string) => {
      setAuthNotice(notice ?? t.authRequiredNotice);
      setAuthModalOpen(true);
    },
    [t.authRequiredNotice],
  );

  const persistPrivatePhoneIfProvided = async (
    personId: string,
    rawPhone: string | undefined,
    ownerMobile: string,
  ) => {
    if (rawPhone === undefined) return;
    const trimmed = rawPhone.trim();
    if (!trimmed) {
      await deletePrivatePhone(personId);
      return;
    }
    try {
      const normalized = normalizeMobileE164(trimmed);
      await savePrivatePhone({
        personId,
        phoneE164: normalized,
        ownerMobile,
        updatedAt: Date.now(),
      });
    } catch {
      await savePrivatePhone({
        personId,
        phoneE164: trimmed,
        ownerMobile,
        updatedAt: Date.now(),
      });
    }
  };

  const sceneCallbacksRef = useRef({
    onSelectPerson: (_id: string, _zoomStage?: TieredInteractionStage) => {},
    onDoubleClickPerson: (_id: string) => {},
    onSelectUnion: (_unionId: string) => {},
    onClearFocus: () => {},
  });

  useEffect(() => {
    sceneCallbacksRef.current = {
      onSelectPerson: (id: string, zoomStage?: TieredInteractionStage) => {
        if (zoomStage === 1 || zoomStage === 2) {
          navigateToPerson(id, false);
          sceneRef.current?.setDrawerOpen(!drawerCollapsed);
          const targetZoom =
            zoomStage === 1 ? TIER1_FOCUS_ZOOM_NORMALIZED : TIER2_PORTRAIT_ZOOM_NORMALIZED;
          requestAnimationFrame(() => {
            sceneRef.current?.focusOnPerson(id, targetZoom);
          });
          return;
        }
        navigateToPerson(id, false);
      },
      onDoubleClickPerson: (id: string) => {
        navigateToPerson(id, false);
        setProfileModalPersonId(id);
      },
      onSelectUnion: (unionId: string) => {
        if (!archive || !canEditUnion(session, archive.unions[unionId])) {
          promptAuth(t.adminOnlyDeleteHint);
          return;
        }
        setEditingUnionId(unionId);
      },
      onClearFocus: () => {
        spacebarFocusedPersonRef.current = null;
        setFocusedPersonId(undefined);
        if (archive && viewMode === 'progressive') {
          setRevealedIds(new Set(Object.keys(archive.people)));
        }
      },
    };
  }, [
    archive,
    drawerCollapsed,
    navigateToPerson,
    session,
    promptAuth,
    t.adminOnlyDeleteHint,
    viewMode,
  ]);

  useEffect(() => {
    if (!viewportRef.current) return;
    const scene = new HeirloomScene(viewportRef.current, {
      onSelectPerson: (id, stage) => sceneCallbacksRef.current.onSelectPerson(id, stage),
      onDoubleClickPerson: (id) => sceneCallbacksRef.current.onDoubleClickPerson(id),
      onSelectUnion: (id) => sceneCallbacksRef.current.onSelectUnion(id),
      onClearFocus: () => sceneCallbacksRef.current.onClearFocus(),
      onCameraStateChange: (state) => {
        cameraStateRef.current = state;
        for (const listener of cameraListenersRef.current) {
          listener(state);
        }
      },
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !archive) return;
    scene.setDrawerOpen(!drawerCollapsed && Boolean(focusedPersonId));
    scene.syncState(archive, layout, visibleSubgraph, focusedPersonId, lineageSets, lang);

    if ((!initialFramedRef.current || pendingFitAllRef.current) && Object.keys(layout.nodes).length > 0) {
      initialFramedRef.current = true;
      pendingFitAllRef.current = false;
      requestAnimationFrame(() => {
        scene.fitAll();
      });
    }
  }, [archive, layout, visibleSubgraph, focusedPersonId, lineageSets, drawerCollapsed, lang, viewMode]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDirectoryOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (profileModalPersonId) setProfileModalPersonId(null);
        else if (editorMode) setEditorMode(null);
        else if (editingUnionId) setEditingUnionId(null);
        else if (directoryOpen) setDirectoryOpen(false);
        else if (archiveMenuOpen) setArchiveMenuOpen(false);
        else if (authModalOpen) setAuthModalOpen(false);
        else if (reviewQueueOpen) setReviewQueueOpen(false);
        else {
          spacebarFocusedPersonRef.current = null;
          setFocusedPersonId(undefined);
          if (archive && viewMode === 'progressive') {
            setRevealedIds(new Set(Object.keys(archive.people)));
          }
        }
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        editorMode ||
        profileModalPersonId ||
        editingUnionId ||
        directoryOpen ||
        archiveMenuOpen ||
        authModalOpen ||
        reviewQueueOpen
      ) {
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        lastSpacePressMsRef.current = 0;
        spacebarFocusedPersonRef.current = null;
        sceneRef.current?.fitAll();
        return;
      }

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        const result = resolveSpacebarAction({
          hasFocusedPerson: Boolean(focusedPersonId),
          nowMs: performance.now(),
          lastSpacePressMs: lastSpacePressMsRef.current,
          isAlreadyFocusedBySpacebar: Boolean(
            focusedPersonId && spacebarFocusedPersonRef.current === focusedPersonId,
          ),
        });
        lastSpacePressMsRef.current = result.nextLastSpacePressMs;
        if (result.action === 'focus-node' && focusedPersonId) {
          spacebarFocusedPersonRef.current = focusedPersonId;
          sceneRef.current?.focusOnPerson(focusedPersonId, 0, {
            eyeLevel: true,
            centerDirectly: true,
          });
        } else {
          spacebarFocusedPersonRef.current = null;
          sceneRef.current?.fitAll();
        }
        return;
      }

      if (!archive || !focusedPersonId) return;
      if (e.key === 'ArrowUp') {
        const parents = getParentsOf(archive, focusedPersonId);
        if (parents[0]) {
          e.preventDefault();
          navigateToPerson(parents[0].id, true);
        }
      } else if (e.key === 'ArrowDown') {
        const children = getChildrenOf(archive, focusedPersonId);
        if (children[0]) {
          e.preventDefault();
          navigateToPerson(children[0].id, true);
        }
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const lateral = [
          ...getSpousesOf(archive, focusedPersonId),
          ...getSiblingsOf(archive, focusedPersonId),
        ];
        if (lateral.length > 0) {
          e.preventDefault();
          navigateToPerson(lateral[0].id, true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    archive,
    archiveMenuOpen,
    authModalOpen,
    directoryOpen,
    editingUnionId,
    editorMode,
    focusedPersonId,
    navigateToPerson,
    profileModalPersonId,
    reviewQueueOpen,
    viewMode,
  ]);

  const handleEditorSubmit = async (submission: PersonEditorSubmission) => {
    if (!archive) return;
    if (!effectiveSession) {
      promptAuth();
      return;
    }

    const { mode, action, existingPersonId } = submission;
    let { primaryDraft, secondParentDraft, unionDraft } = submission;

    if (mode.kind === 'edit') {
      const target = archive.people[mode.personId];
      if (!target || !canEditPerson(effectiveSession, target)) {
        showToast(t.adminOnlyDeleteHint, 'error');
        return;
      }
    }

    // Automatically generate missing English <-> Tamil translations on names, locations, occupations & bio entries
    if (primaryDraft) {
      primaryDraft = await enrichDraftWithBilingualTranslations(primaryDraft);
    }
    if (secondParentDraft) {
      secondParentDraft = await enrichDraftWithBilingualTranslations(secondParentDraft);
    }
    if (unionDraft) {
      unionDraft = await enrichUnionDraftWithBilingualTranslations(unionDraft);
    }

    if (!isAdminSession(effectiveSession)) {
      if (!allowMemberSubmissions) {
        showToast(t.submissionsLockedByAdmin, 'error');
        return;
      }
      try {
        let subAction: Parameters<typeof createPendingSubmission>[0]['action'] = 'create-root';
        let summary = '';
        let targetPersonId: string | undefined;
        let attachToUnionId: string | undefined;

        if (mode.kind === 'root') {
          subAction = 'create-root';
          summary = `Add founding individual: ${primaryDraft?.name ?? ''}`;
        } else if (mode.kind === 'edit') {
          subAction = 'update-person';
          targetPersonId = mode.personId;
          summary = `Update profile: ${primaryDraft?.name ?? ''}`;
        } else if (mode.kind === 'add-spouse') {
          targetPersonId = mode.personId;
          attachToUnionId = mode.attachToUnionId;
          subAction = action === 'link' ? 'link-spouse' : 'add-spouse';
          summary =
            action === 'link'
              ? `Link existing spouse for ${archive.people[mode.personId]?.name ?? ''}`
              : `Add spouse ${primaryDraft?.name ?? ''} for ${archive.people[mode.personId]?.name ?? ''}`;
        } else if (mode.kind === 'add-child') {
          targetPersonId = mode.parentId;
          attachToUnionId = mode.unionId;
          subAction = action === 'link' ? 'link-child' : 'add-child';
          summary =
            action === 'link'
              ? `Link existing child for ${archive.people[mode.parentId]?.name ?? ''}`
              : `Add child ${primaryDraft?.name ?? ''} of ${archive.people[mode.parentId]?.name ?? ''}`;
        } else if (mode.kind === 'add-parents') {
          targetPersonId = mode.childId;
          subAction = action === 'link' ? 'link-parent' : 'add-parents';
          summary =
            action === 'link'
              ? `Link parent for ${archive.people[mode.childId]?.name ?? ''}`
              : `Add parent(s) ${primaryDraft?.name ?? ''}${secondParentDraft ? ` & ${secondParentDraft.name}` : ''} for ${archive.people[mode.childId]?.name ?? ''}`;
        } else if (mode.kind === 'add-sibling') {
          targetPersonId = mode.personId;
          subAction = action === 'link' ? 'link-sibling' : 'add-sibling';
          summary =
            action === 'link'
              ? `Link existing sibling for ${archive.people[mode.personId]?.name ?? ''}`
              : `Add sibling ${primaryDraft?.name ?? ''} of ${archive.people[mode.personId]?.name ?? ''}`;
        }

        const pending = createPendingSubmission({
          archive,
          session: effectiveSession,
          action: subAction,
          summary,
          payload: {
            primaryDraft,
            secondParentDraft,
            unionDraft,
            targetPersonId,
            existingPersonId,
            attachToUnionId,
          },
        });
        const saved = await enqueuePendingSubmissionHybrid(pending);
        setSubmissions((prev) => [saved, ...prev]);
        setEditorMode(null);
        showToast(t.submittedForApprovalToast, 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to submit.');
      }
      return;
    }

    try {
      const actor = effectiveSession.mobileE164;
      if (mode.kind === 'root' && primaryDraft) {
        const res = addRootPerson(archive, primaryDraft, actor);
        await persistPrivatePhoneIfProvided(res.personId, primaryDraft.privatePhone, actor);
        commitArchive(res.archive);
        setRevealedIds((prev) => new Set(prev).add(res.personId));
        setFocusedPersonId(res.personId);
        setBreadcrumbs([res.personId]);
        setEditorMode(null);
        requestAnimationFrame(() => sceneRef.current?.focusOnPerson(res.personId));
        return;
      }

      if (mode.kind === 'edit' && primaryDraft) {
        invalidatePersonTexture(mode.personId);
        await persistPrivatePhoneIfProvided(
          mode.personId,
          primaryDraft.privatePhone,
          archive.people[mode.personId]?.createdByMobile ?? actor,
        );
        let next = updatePersonProfile(archive, mode.personId, primaryDraft, actor);
        next = syncSpousesGender(next, mode.personId, primaryDraft.gender, actor);
        commitArchive(next);
        setEditorMode(null);
        return;
      }

      if (mode.kind === 'add-spouse') {
        if (action === 'link' && existingPersonId) {
          const res = linkExistingSpouse(
            archive,
            mode.personId,
            existingPersonId,
            unionDraft,
            mode.attachToUnionId,
            actor,
          );
          commitArchive(res.archive);
          setRevealedIds((prev) => new Set(prev).add(existingPersonId).add(mode.personId));
          setFocusedPersonId(existingPersonId);
        } else if (primaryDraft) {
          const res = addSpouse(
            archive,
            mode.personId,
            primaryDraft,
            unionDraft,
            mode.attachToUnionId,
            actor,
          );
          const syncedArchive = syncSpousesGender(
            res.archive,
            res.personId,
            primaryDraft.gender,
            actor,
          );
          await persistPrivatePhoneIfProvided(res.personId, primaryDraft.privatePhone, actor);
          commitArchive(syncedArchive);
          setRevealedIds((prev) => new Set(prev).add(res.personId).add(mode.personId));
          setFocusedPersonId(res.personId);
          requestAnimationFrame(() => sceneRef.current?.focusOnPerson(res.personId));
        }
        setEditorMode(null);
        return;
      }

      if (mode.kind === 'add-child') {
        if (action === 'link' && existingPersonId) {
          const res = linkExistingChild(archive, mode.parentId, existingPersonId, mode.unionId, actor);
          commitArchive(res.archive);
          setRevealedIds((prev) => new Set(prev).add(existingPersonId).add(mode.parentId));
          setFocusedPersonId(existingPersonId);
        } else if (primaryDraft) {
          const res = addChild(archive, mode.parentId, primaryDraft, mode.unionId, actor);
          const syncedArchive = syncSpousesGender(
            res.archive,
            res.personId,
            primaryDraft.gender,
            actor,
          );
          await persistPrivatePhoneIfProvided(res.personId, primaryDraft.privatePhone, actor);
          commitArchive(syncedArchive);
          setRevealedIds((prev) => new Set(prev).add(res.personId).add(mode.parentId));
          setFocusedPersonId(res.personId);
          requestAnimationFrame(() => sceneRef.current?.focusOnPerson(res.personId));
        }
        setEditorMode(null);
        return;
      }

      if (mode.kind === 'add-parents') {
        if (action === 'link' && existingPersonId) {
          const res = linkExistingParent(archive, mode.childId, existingPersonId, actor);
          commitArchive(res.archive);
          setRevealedIds((prev) => new Set(prev).add(existingPersonId).add(mode.childId));
          setFocusedPersonId(existingPersonId);
        } else if (primaryDraft) {
          const res = addParents(
            archive,
            mode.childId,
            primaryDraft,
            secondParentDraft,
            unionDraft,
            actor,
          );
          if (res.parentIds[0]) {
            await persistPrivatePhoneIfProvided(res.parentIds[0], primaryDraft.privatePhone, actor);
          }
          commitArchive(res.archive);
          setRevealedIds((prev) => {
            const nextSet = new Set(prev);
            nextSet.add(mode.childId);
            for (const pid of res.parentIds) nextSet.add(pid);
            return nextSet;
          });
          if (res.parentIds[0]) {
            setFocusedPersonId(res.parentIds[0]);
            requestAnimationFrame(() => sceneRef.current?.focusOnPerson(res.parentIds[0]));
          }
        }
        setEditorMode(null);
        return;
      }

      if (mode.kind === 'add-sibling') {
        if (action === 'link' && existingPersonId) {
          const res = linkExistingSibling(archive, mode.personId, existingPersonId, actor);
          commitArchive(res.archive);
          setRevealedIds((prev) => new Set(prev).add(existingPersonId).add(mode.personId));
          setFocusedPersonId(existingPersonId);
        } else if (primaryDraft) {
          const res = addSibling(archive, mode.personId, primaryDraft, actor);
          const syncedArchive = syncSpousesGender(
            res.archive,
            res.personId,
            primaryDraft.gender,
            actor,
          );
          await persistPrivatePhoneIfProvided(res.personId, primaryDraft.privatePhone, actor);
          commitArchive(syncedArchive);
          setRevealedIds((prev) => new Set(prev).add(res.personId).add(mode.personId));
          setFocusedPersonId(res.personId);
          requestAnimationFrame(() => sceneRef.current?.focusOnPerson(res.personId));
        }
        setEditorMode(null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operation could not be completed.');
    }
  };

  const handleQuickUploadPhoto = async (personId: string, photo: PhotoReference) => {
    if (!archive || !archive.people[personId]) return;
    if (!session) {
      promptAuth();
      return;
    }
    const p = archive.people[personId];
    if (!canEditPerson(session, p)) {
      showToast(t.adminOnlyDeleteHint, 'error');
      return;
    }

    if (!isAdminSession(effectiveSession)) {
      const pending = createPendingSubmission({
        archive,
        session,
        action: 'upload-photo',
        summary: `Upload portrait for ${formatFullName(p)}`,
        payload: { targetPersonId: personId, photo },
      });
      const saved = await enqueuePendingSubmissionHybrid(pending);
      setSubmissions((prev) => [saved, ...prev]);
      showToast(t.submittedForApprovalToast, 'info');
      return;
    }

    invalidatePersonTexture(personId);
    const next = updatePersonProfile(
      archive,
      personId,
      {
        name: p.name,
        gender: p.gender,
        birthYear: p.birthYear,
        birthDate: p.birthDate,
        birthPlace: p.birthPlace,
        isLiving: p.isLiving,
        deathYear: p.deathYear,
        deathDate: p.deathDate,
        restingPlace: p.restingPlace,
        occupation: p.occupation,
        epitaph: p.epitaph,
        biography: p.biography,
        translations: p.translations,
        photo,
      },
      session.mobileE164,
    );
    commitArchive(next);
  };

  const handleQuickUpdateGender = async (personId: string, gender: GenderCode) => {
    if (!archive || !archive.people[personId]) return;
    if (!session) {
      promptAuth();
      return;
    }
    const p = archive.people[personId];
    if (!canEditPerson(session, p)) {
      showToast(t.adminOnlyDeleteHint, 'error');
      return;
    }
    if (p.gender === gender) return;

    const updatedDraft = {
      name: p.name,
      gender,
      birthYear: p.birthYear,
      birthDate: p.birthDate,
      birthPlace: p.birthPlace,
      isLiving: p.isLiving,
      deathYear: p.deathYear,
      deathDate: p.deathDate,
      restingPlace: p.restingPlace,
      occupation: p.occupation,
      epitaph: p.epitaph,
      biography: p.biography,
      translations: p.translations,
      photo: p.photo,
    };

    if (!isAdminSession(effectiveSession)) {
      const pending = createPendingSubmission({
        archive,
        session,
        action: 'update-person',
        summary: `Update gender for ${formatFullName(p)}`,
        payload: { targetPersonId: personId, primaryDraft: updatedDraft },
      });
      const saved = await enqueuePendingSubmissionHybrid(pending);
      setSubmissions((prev) => [saved, ...prev]);
      showToast(t.submittedForApprovalToast, 'info');
      return;
    }

    let next = updatePersonProfile(archive, personId, updatedDraft, session.mobileE164);
    next = syncSpousesGender(next, personId, gender, session.mobileE164);
    commitArchive(next);
  };

  const handleDeletePerson = async (personId: string) => {
    if (!archive) return;
    if (!session) {
      promptAuth();
      return;
    }
    const target = archive.people[personId];
    if (!target || !canImmediateDeleteConfirmed(session)) {
      showToast(t.editOnlyAuthorizedHint, 'error');
      return;
    }

    const res = deleteGuardedPerson(archive, personId, {
      allowConnectedOverride: true,
      deletedByMobile: effectiveSession?.mobileE164 ?? session.mobileE164,
    });
    invalidatePersonTexture(personId);
    await deletePrivatePhone(personId);
    commitArchive(res.archive);
    setRevealedIds((prev) => {
      const next = new Set(prev);
      next.delete(personId);
      if (res.nextFocusId) next.add(res.nextFocusId);
      return next;
    });
    setBreadcrumbs((prev) => prev.filter((id) => id !== personId));
    setProfileModalPersonId((prev) => (prev === personId ? null : prev));
    setFocusedPersonId(res.nextFocusId);
  };

  const handleApproveSubmission = async (sub: PendingSubmission) => {
    if (
      !archive ||
      !effectiveSession ||
      !canApproveSubmissionForArchive(effectiveSession, archive, sub)
    ) {
      return;
    }
    try {
      if (sub.payload.targetPersonId) {
        invalidatePersonTexture(sub.payload.targetPersonId);
      }
      const res = applySubmissionToArchive(archive, sub, effectiveSession);

      // Persist submitted private phone cleanly into isolated Private Phone Vault
      const rawPhone = sub.payload.primaryDraft?.privatePhone;
      const targetPhonePersonId =
        sub.action === 'update-person'
          ? sub.payload.targetPersonId
          : res.focusPersonId;
      if (targetPhonePersonId && rawPhone !== undefined) {
        await persistPrivatePhoneIfProvided(
          targetPhonePersonId,
          rawPhone,
          sub.submittedByMobile,
        );
      }

      commitArchive(res.archive);

      const resolved: PendingSubmission = {
        ...sub,
        status: 'approved',
        reviewedAt: Date.now(),
        reviewedByMobile: effectiveSession.mobileE164,
      };
      await resolvePendingSubmissionHybrid(resolved);
      setSubmissions((prev) => prev.map((s) => (s.id === sub.id ? resolved : s)));

      if (res.focusPersonId && res.archive.people[res.focusPersonId]) {
        setRevealedIds((prev) =>
          expandNodeContext(res.archive, new Set(prev).add(res.focusPersonId!), res.focusPersonId!),
        );
        setFocusedPersonId(res.focusPersonId);
        requestAnimationFrame(() => sceneRef.current?.focusOnPerson(res.focusPersonId!));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed.');
    }
  };

  const handleRejectSubmission = async (sub: PendingSubmission) => {
    if (
      !archive ||
      !effectiveSession ||
      !canApproveSubmissionForArchive(effectiveSession, archive, sub)
    ) {
      return;
    }
    const resolved: PendingSubmission = {
      ...sub,
      status: 'rejected',
      reviewedAt: Date.now(),
      reviewedByMobile: effectiveSession.mobileE164,
    };
    await resolvePendingSubmissionHybrid(resolved);
    setSubmissions((prev) => prev.map((s) => (s.id === sub.id ? resolved : s)));
  };

  const handleWithdrawSubmission = async (sub: PendingSubmission) => {
    if (!archive || !session || !canWithdrawPendingSubmission(session, sub)) return;
    await withdrawPendingSubmissionHybrid(sub.id, archive.id);
    setSubmissions((prev) => prev.filter((s) => s.id !== sub.id));
  };

  const handleSaveUnion = async (unionId: string, draft: UnionDraft) => {
    if (!archive || !canEditUnion(session, archive.unions[unionId])) return;
    const enriched = await enrichUnionDraftWithBilingualTranslations(draft);
    commitArchive(updateUnionDetails(archive, unionId, enriched));
    setEditingUnionId(null);
  };

  const handleDeleteUnion = (unionId: string) => {
    if (!archive || !isAdminSession(session)) {
      showToast(t.editOnlyAuthorizedHint, 'error');
      return;
    }
    const union = archive.unions[unionId];
    if (union && union.childIds.length > 0) {
      showToast(t.adminProtectedDescendants(union.childIds.length), 'error');
      return;
    }
    commitArchive(deleteUnion(archive, unionId));
    setEditingUnionId(null);
  };

  const handleLoadArchive = (loaded: FamilyArchive) => {
    for (const id of Object.keys(archive?.people ?? {})) {
      invalidatePersonTexture(id);
    }
    const startFocus = loaded.rootPersonId ?? Object.keys(loaded.people)[0];
    initialFramedRef.current = false;
    commitArchive(loaded);
    setFocusedPersonId(startFocus);
    setPreviousFocusId(undefined);
    setRevealedIds(seedInitialRevealedIds(loaded, startFocus));
    setBreadcrumbs(startFocus ? [startFocus] : []);
    void fetchPendingQueueHybrid(loaded.id).then(setSubmissions);
  };

  const handleCreateBlankArchive = () => {
    const adminMob = getConfiguredAdminMobile();
    const blank = createEmptyArchive(
      lang === 'ta' ? 'எங்கள் குடும்ப வரலாறு' : 'My Family Chronicle',
      lang === 'ta' ? 'பல தலைமுறை குடும்ப மரபு ஆவணம்' : 'Multi-generational heirloom archive',
      adminMob,
    );
    handleLoadArchive(blank);
  };

  const handleRestoreSample = () => {
    handleLoadArchive(createSampleHeirloomArchive(getConfiguredAdminMobile()));
  };

  const handleLoadTamilSample = () => {
    setLang('ta');
    handleLoadArchive(createTamilSampleArchive(getConfiguredAdminMobile()));
  };

  const totalPeople = archive ? Object.keys(archive.people).length : 0;
  const focusedPerson =
    archive && focusedPersonId ? archive.people[focusedPersonId] : undefined;
  const profileModalPerson =
    archive && profileModalPersonId ? archive.people[profileModalPersonId] : undefined;
  const editingUnion =
    archive && editingUnionId ? archive.unions[editingUnionId] : undefined;

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const approvablePendingCount =
    archive && effectiveSession
      ? effectiveRole === 'admin'
        ? pendingCount
        : effectiveRole === 'representative'
          ? submissions.filter((s) =>
              canApproveSubmissionForArchive(effectiveSession, archive, s),
            ).length
          : 0
      : 0;
  const myPendingCount = effectiveSession
    ? submissions.filter(
        (s) => s.status === 'pending' && s.submittedByMobile === effectiveSession.mobileE164,
      ).length
    : 0;

  return (
    <ScreenProtectionProvider value={screenProtection}>
    <div
      className={`app-shell ${screenProtection.redacted ? 'is-drm-redacted' : ''}`}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
      }}
    >
      <div ref={viewportRef} className="scene-viewport" />

      {/* Top Floating Editorial Bar */}
      <header className="top-bar">
        <div className="top-bar__left">
          <button
            type="button"
            className="archive-brand-btn"
            onClick={() => setArchiveMenuOpen(true)}
            title={t.vaultTitle}
          >
            <Archive size={15} strokeWidth={1.5} className="brass-icon" />
            <div className="archive-brand-btn__text">
              <span className="archive-brand-btn__title">
                {archive?.title ?? t.loadingArchive}
              </span>
              <span className="archive-brand-btn__meta mono-num">
                {t.profilesCount(totalPeople)} · {t.tiersCount(layout.generations.length)}
              </span>
            </div>
          </button>

          {breadcrumbs.length > 0 && archive && (
            <nav className="breadcrumb-trail" aria-label="Lineage traversal trail">
              {breadcrumbs.map((id, idx) => {
                const p = archive.people[id];
                if (!p) return null;
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${id}-${idx}`}>
                    {idx > 0 && <span className="breadcrumb-sep">›</span>}
                    <button
                      type="button"
                      className={`breadcrumb-item ${isLast ? 'is-current' : ''}`}
                      onClick={() => navigateToPerson(id, true)}
                    >
                      {formatShortDisplayName(p, lang)}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          )}
        </div>

        {/* View Mode Segmented Switcher */}
        <div className="mode-switcher" role="tablist" aria-label="Lineage visibility mode">
          {(
            [
              ['progressive', t.modeProgressive],
              ['lineage', t.modeLineage],
              ['complete', t.modeComplete],
            ] as const
          ).map(([modeKey, label]) => (
            <button
              key={modeKey}
              type="button"
              data-testid={`mode-tab-${modeKey}`}
              role="tab"
              aria-selected={viewMode === modeKey}
              className={`mode-switcher__tab ${viewMode === modeKey ? 'is-active' : ''}`}
              onClick={() => {
                pendingFitAllRef.current = true;
                if (modeKey === 'progressive' && archive && focusedPersonId) {
                  setRevealedIds(computeFocusedChainIds(archive, focusedPersonId));
                }
                if (viewMode === modeKey) {
                  requestAnimationFrame(() => sceneRef.current?.fitAll());
                } else {
                  setViewMode(modeKey);
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Right Utility, Language & Auth Controls */}
        <div className="top-bar__right">
          <button
            type="button"
            data-testid="lang-toggle-btn"
            className="bar-pill-btn"
            onClick={() => setLang((prev) => (prev === 'en' ? 'ta' : 'en'))}
            title="Switch Language (English / தமிழ்)"
          >
            <Languages size={14} strokeWidth={1.5} className="brass-icon" />
            <span>{lang === 'en' ? 'தமிழ்' : 'EN'}</span>
          </button>

          <button
            type="button"
            className="bar-pill-btn"
            onClick={() => setDirectoryOpen(true)}
            disabled={totalPeople === 0}
          >
            <Search size={14} strokeWidth={1.5} />
            <span>{t.indexSearch}</span>
            <kbd>Ctrl K</kbd>
          </button>

          <button
            type="button"
            className="bar-pill-btn"
            onClick={() => sceneRef.current?.fitAll()}
            title={t.frameTree}
          >
            <Compass size={14} strokeWidth={1.5} />
            <span>{t.frameTree}</span>
          </button>

          <button
            type="button"
            data-testid="entry-sound-toggle-btn"
            className="bar-pill-btn"
            onClick={() => void toggleEntrySoundMute()}
            title={
              soundState.hasSound
                ? soundState.muted
                  ? lang === 'ta'
                    ? 'ஒலியை இயக்கு'
                    : `Unmute Entry Sound (${soundState.sourceLabel ?? 'Audio'})`
                  : lang === 'ta'
                    ? 'ஒலியை முடக்கு'
                    : `Mute Entry Sound (${soundState.sourceLabel ?? 'Audio'})`
                : lang === 'ta'
                  ? 'நுழைவு ஒலி (ஒலிக்கோப்பு இல்லை — அமைதியாக இயங்குகிறது)'
                  : 'Entry Sound (No audio file loaded)'
            }
          >
            {soundState.muted || !soundState.hasSound ? (
              <VolumeX size={14} strokeWidth={1.5} />
            ) : (
              <Volume2 size={14} strokeWidth={1.5} className="brass-icon" />
            )}
          </button>

          {isAdminSession(session) && (
            <button
              type="button"
              data-testid="open-admin-settings-btn"
              className="bar-pill-btn bar-pill-btn--admin"
              onClick={() => setAdminSettingsOpen(true)}
              title={t.adminSettingsTitle}
            >
              <Settings size={14} strokeWidth={1.6} className="brass-icon" />
              <span>{t.openAdminSettingsBtn}</span>
            </button>
          )}

          {effectiveSession && (
            <button
              type="button"
              data-testid="review-queue-btn"
              className={`bar-pill-btn ${approvablePendingCount > 0 ? 'bar-pill-btn--alert' : ''}`}
              onClick={() => setReviewQueueOpen(true)}
            >
              <ClipboardCheck size={14} strokeWidth={1.5} className="brass-icon" />
              <span>
                {effectiveRole === 'admin' || effectiveRole === 'representative'
                  ? t.pendingQueueBtn(approvablePendingCount)
                  : `${t.mySubmissionsTab} (${myPendingCount})`}
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="auth-role-btn"
            className={`bar-pill-btn ${effectiveRole === 'admin' ? 'bar-pill-btn--admin' : effectiveRole === 'representative' ? 'bar-pill-btn--rep' : ''}`}
            onClick={() => {
              setAuthNotice(undefined);
              setAuthModalOpen(true);
            }}
          >
            {effectiveRole === 'admin' || effectiveRole === 'representative' ? (
              <ShieldCheck size={14} strokeWidth={1.5} className="brass-icon" />
            ) : (
              <Phone size={14} strokeWidth={1.5} />
            )}
            <span>
              {effectiveSession
                ? `${effectiveSession.displayName.split(' ')[0]} · ${
                    effectiveRole === 'admin'
                      ? t.roleAdmin
                      : effectiveRole === 'representative'
                        ? t.roleRepresentative
                        : t.roleMember
                  }`
                : t.signIn}
            </span>
          </button>

          {totalPeople === 0 && (
            <button
              type="button"
              className="btn btn--brass btn--sm"
              onClick={() => {
                if (!session) return promptAuth();
                setEditorMode({ kind: 'root' });
              }}
            >
              <Plus size={14} strokeWidth={1.6} />
              {t.addFoundingPerson}
            </button>
          )}
        </div>
      </header>

      {translating && <div className="translating-pill">{t.translatingLabel}</div>}

      {/* Visible Administrator Governance & Edit Column in Overview */}
      {archive && totalPeople > 0 && (
        <AdminOverviewColumn
          lang={lang}
          archive={archive}
          session={effectiveSession}
          focusedPersonId={focusedPersonId}
          collapsed={adminColumnCollapsed}
          onToggleCollapse={() => setAdminColumnCollapsed((prev) => !prev)}
          onSelectPerson={(id) => navigateToPerson(id, true)}
          onAddRoot={() => setEditorMode({ kind: 'root' })}
          onAddChildForFocused={() =>
            focusedPersonId
              ? setEditorMode({ kind: 'add-child', parentId: focusedPersonId })
              : setEditorMode({ kind: 'root' })
          }
          onEditPerson={(id) => setEditorMode({ kind: 'edit', personId: id })}
          onOpenAdminSettings={() => setAdminSettingsOpen(true)}
        />
      )}

      {/* Bottom-Left Archival Camera Navigator (Joystick, Zoom Wheel, Reset & Center) */}
      {totalPeople > 0 && (
        <CameraHudBridge
          lang={lang}
          cameraStateRef={cameraStateRef}
          subscribeCameraState={subscribeCameraState}
          hasFocus={Boolean(focusedPersonId)}
          viewMode={viewMode}
          onZoomBy={(factor) => sceneRef.current?.zoomBy(factor)}
          onZoomNormalized={(norm) => sceneRef.current?.setZoomNormalized(norm)}
          onJoystickChange={(nx, ny) => sceneRef.current?.setJoystickInput(nx, ny)}
          onResetAndCenter={() => sceneRef.current?.resetAndCenter()}
          onClearFocus={() => {
            spacebarFocusedPersonRef.current = null;
            setFocusedPersonId(undefined);
            if (archive && viewMode === 'progressive') {
              setRevealedIds(new Set(Object.keys(archive.people)));
            }
          }}
          onUnfurlAll={() => {
            if (!archive) return;
            pendingFitAllRef.current = true;
            setRevealedIds(new Set(Object.keys(archive.people)));
          }}
          onFocusWindow={() => {
            if (!archive) return;
            setRevealedIds(seedInitialRevealedIds(archive, focusedPersonId));
            if (focusedPersonId) {
              requestAnimationFrame(() => sceneRef.current?.focusOnPerson(focusedPersonId));
            }
          }}
        />
      )}

      {/* Empty Archive Onboarding */}
      {archive && totalPeople === 0 && (
        <div className="empty-stage-card">
          <span className="eyebrow">{t.emptyEyebrow}</span>
          <h1>{t.emptyHeading}</h1>
          <p>{t.emptyBody}</p>
          <div className="empty-stage-card__actions">
            <button
              type="button"
              className="btn btn--brass"
              onClick={() => {
                if (!session) return promptAuth();
                setEditorMode({ kind: 'root' });
              }}
            >
              <Plus size={15} strokeWidth={1.6} />
              {t.addFoundingPerson}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleLoadTamilSample}
            >
              {t.exploreTamilSample}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleRestoreSample}
            >
              {t.exploreSample}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setArchiveMenuOpen(true)}
            >
              {t.importBundle}
            </button>
          </div>
        </div>
      )}

      {/* Right Editorial Dossier Drawer */}
      {archive && focusedPerson && (
        <DossierDrawer
          lang={lang}
          archive={archive}
          person={focusedPerson}
          session={effectiveSession}
          anchorPersonId={previousFocusId}
          collapsed={drawerCollapsed}
          onToggleCollapse={() => setDrawerCollapsed((prev) => !prev)}
          onNavigatePerson={(id) => navigateToPerson(id, true)}
          onOpenProfileModal={(id) => setProfileModalPersonId(id)}
          onOpenEditor={(mode) => setEditorMode(mode)}
          onOpenUnionEditor={(unionId) => setEditingUnionId(unionId)}
          onQuickUploadPhoto={(id, photo) => void handleQuickUploadPhoto(id, photo)}
          onQuickUpdateGender={(id, gender) => void handleQuickUpdateGender(id, gender)}
          onRequireAuth={() => promptAuth()}
        />
      )}

      {/* Lazy-Loaded Modals (split out of initial 3D viewer bundle) */}
      <Suspense fallback={null}>
        {/* Double-Click Individual Profile Modal (Houses Occupation / Calling) */}
        {archive && profileModalPerson && (
          <ProfileModal
            lang={lang}
            archive={archive}
            person={profileModalPerson}
            session={effectiveSession}
            onNavigatePerson={(id) => navigateToPerson(id, true)}
            onOpenEditor={(mode) => setEditorMode(mode)}
            onQuickUpdateGender={(id, gender) => void handleQuickUpdateGender(id, gender)}
            onRequireAuth={() => promptAuth()}
            onClose={() => setProfileModalPersonId(null)}
          />
        )}

        {archive && editorMode && (
          <PersonEditorModal
            lang={lang}
            archive={archive}
            session={effectiveSession}
            mode={editorMode}
            onClose={() => setEditorMode(null)}
            onSubmit={(sub) => void handleEditorSubmit(sub)}
            onDeletePerson={(id) => handleDeletePerson(id)}
          />
        )}

        {archive && editingUnion && (
          <UnionEditorModal
            lang={lang}
            archive={archive}
            union={editingUnion}
            canDelete={isAdminSession(effectiveSession) && editingUnion.childIds.length === 0}
            onDelete={handleDeleteUnion}
            onClose={() => setEditingUnionId(null)}
            onSave={(unionId, draft) => void handleSaveUnion(unionId, draft)}
          />
        )}

        {archive && directoryOpen && (
          <DirectoryModal
            lang={lang}
            archive={archive}
            session={effectiveSession}
            focusedPersonId={focusedPersonId}
            onSelectPerson={(id) => navigateToPerson(id, true)}
            onEditPerson={(id) => setEditorMode({ kind: 'edit', personId: id })}
            onClose={() => setDirectoryOpen(false)}
          />
        )}

        {archive && archiveMenuOpen && (
          <ArchiveMenuModal
            lang={lang}
            archive={archive}
            session={effectiveSession}
            onUpdateTitle={(title, subtitle) => {
              if (!canManageArchiveSettings(effectiveSession)) return;
              commitArchive({ ...archive, title, subtitle, updatedAt: Date.now() });
            }}
            onCreateBlankArchive={handleCreateBlankArchive}
            onRestoreSampleArchive={handleRestoreSample}
            onLoadTamilSampleArchive={handleLoadTamilSample}
            onLoadArchive={handleLoadArchive}
            onRequireAuth={() => promptAuth()}
            onClose={() => setArchiveMenuOpen(false)}
          />
        )}

        {authModalOpen && (
          <AuthGateModal
            lang={lang}
            currentSession={effectiveSession}
            notice={authNotice}
            onAuthenticated={(nextSession) => {
              setSession(nextSession);
              setAuthNotice(undefined);
            }}
            onAdminMobileChanged={(nextAdminMobile) => {
              if (archive) {
                commitArchive({ ...archive, adminMobile: nextAdminMobile });
              }
              setSession(loadActiveSession());
            }}
            onOpenAdminSettings={() => setAdminSettingsOpen(true)}
            onSignOut={() => {
              signOutSession();
              setSession(null);
            }}
            onClose={() => setAuthModalOpen(false)}
          />
        )}

        {archive && adminSettingsOpen && isAdminSession(effectiveSession) && (
          <AdminSettingsModal
            lang={lang}
            archive={archive}
            session={effectiveSession}
            submissions={submissions}
            onDeletePerson={(id) => handleDeletePerson(id)}
            onApproveDeleteSubmission={(sub) => handleApproveSubmission(sub)}
            onRejectSubmission={(sub) => handleRejectSubmission(sub)}
            onAdminMobileChanged={(nextAdminMobile) => {
              if (archive) {
                commitArchive({ ...archive, adminMobile: nextAdminMobile });
              }
              setSession(loadActiveSession());
            }}
            onUpdateArchiveSettings={(nextSettings) => {
              if (!archive) return;
              commitArchive({ ...archive, settings: nextSettings, updatedAt: Date.now() });
              if (nextSettings.defaultViewMode) {
                pendingFitAllRef.current = true;
                setViewMode(nextSettings.defaultViewMode);
              }
            }}
            onUpdateArchiveMeta={(title, subtitle) => {
              if (!archive) return;
              commitArchive({ ...archive, title, subtitle, updatedAt: Date.now() });
            }}
            onRevokeRepresentative={(personId) => {
              if (!archive || !archive.people[personId]) return;
              const nextPeople = {
                ...archive.people,
                [personId]: {
                  ...archive.people[personId],
                  isExternalFamily: false,
                  representativeMobile: undefined,
                  representativeName: undefined,
                  updatedAt: Date.now(),
                },
              };
              commitArchive({ ...archive, people: nextPeople, updatedAt: Date.now() });
            }}
            onClearDeletedLog={() => {
              if (!archive) return;
              commitArchive({ ...archive, deletedPeople: [], updatedAt: Date.now() });
            }}
            onSelectPerson={(id) => navigateToPerson(id, true)}
            onClose={() => setAdminSettingsOpen(false)}
          />
        )}

        {archive && effectiveSession && reviewQueueOpen && (
          <ReviewQueueModal
            lang={lang}
            archive={archive}
            session={effectiveSession}
            submissions={submissions}
            onApprove={(sub) => void handleApproveSubmission(sub)}
            onReject={(sub) => void handleRejectSubmission(sub)}
            onWithdraw={(sub) => void handleWithdrawSubmission(sub)}
            onNavigatePerson={(id) => navigateToPerson(id, true)}
            onEditPerson={(id) => setEditorMode({ kind: 'edit', personId: id })}
            onOpenAdminSettings={() => setAdminSettingsOpen(true)}
            onClose={() => setReviewQueueOpen(false)}
          />
        )}
      </Suspense>

      {archive && !effectiveSession && !allowGuestView && (
        <div
          className="screen-shield-curtain"
          data-testid="guest-restricted-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={t.guestRestrictedTitle}
        >
          <div className="screen-shield-curtain__card">
            <ShieldAlert size={34} strokeWidth={1.5} className="brass-icon" />
            <h2>{t.guestRestrictedTitle}</h2>
            <p>{t.guestRestrictedSubtitle}</p>
            <button
              type="button"
              className="btn btn--brass"
              onClick={() => promptAuth()}
            >
              {t.signIn}
            </button>
          </div>
        </div>
      )}

      {screenProtection.redacted && (
        <div
          className="screen-shield-curtain"
          data-testid="screen-protection-curtain"
          role="alertdialog"
          aria-modal="true"
          aria-label={t.drmShieldTitle}
          onClick={screenProtection.resumeView}
        >
          <div className="screen-shield-curtain__card" onClick={(e) => e.stopPropagation()}>
            <ShieldAlert size={34} strokeWidth={1.5} className="brass-icon" />
            <h2>{t.drmShieldTitle}</h2>
            <p>{t.drmShieldSubtitle}</p>
            <button
              type="button"
              data-testid="drm-resume-btn"
              className="btn btn--brass"
              onClick={screenProtection.resumeView}
            >
              {t.drmResumeBtn}
            </button>
          </div>
        </div>
      )}

      <div className="print-drm-block" aria-hidden="true">
        {t.drmPrintBlockedMsg}
      </div>

      {toast && (
        <div
          className={`toast-banner ${toast.tone === 'info' ? 'toast-banner--info' : ''}`}
          role="alert"
        >
          {toast.text}
        </div>
      )}
    </div>
    </ScreenProtectionProvider>
  );
}

export default App;
