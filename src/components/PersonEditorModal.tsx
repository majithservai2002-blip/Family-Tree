import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Languages, Link2, Lock, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import {
  formatDateMaskInput,
  validateBirthPassingChronology,
} from '../engine/dateValidation';
import {
  validateCrossLingualPair,
  validatePersonDraftLinguisticSync,
} from '../engine/linguisticValidation';
import {
  evaluatePersonDeletionEligibility,
  formatFullName,
  formatLifespan,
  getInitials,
  getOppositeBinaryGender,
  getParentsOf,
  getSiblingsOf,
  isAncestorOf,
} from '../engine/lineageGraph';
import {
  canAccessPrivatePhone,
  canDesignateRepresentative,
  isAdminSession,
} from '../engine/rbac';
import { getTranslations } from '../i18n/translations';
import { normalizeMobileE164 } from '../services/authService';
import {
  detectLanguage,
  enrichDraftWithBilingualTranslations,
  resolveCommittedEnglishWord,
  TRANSLATABLE_FIELDS,
  translateEnglishToTamil,
  translateTamilToEnglish,
  translateTextBilingual,
  type TranslatableField,
  type TranslationFieldContext,
} from '../services/translationService';
import { getPrivatePhone } from '../storage/archiveDb';
import type {
  FamilyArchive,
  LanguageCode,
  Person,
  PersonDraft,
  PersonTranslations,
  PrivatePhoneRecord,
  UnionDraft,
  UnionKind,
  UserSession,
} from '../types/lineage';
import type { RelativeActionMode } from './DossierDrawer';
import { GenderTickBox } from './GenderTickBox';
import { PortraitFramingStudio } from './PortraitFramingStudio';
import { PortraitThumb } from './PortraitThumb';
import { TransliteratedInput } from './TransliteratedInput';

export type EditorModalMode = { kind: 'root' } | RelativeActionMode;

export interface PersonEditorSubmission {
  mode: EditorModalMode;
  action: 'create' | 'link';
  primaryDraft?: PersonDraft;
  secondParentDraft?: PersonDraft;
  unionDraft?: UnionDraft;
  existingPersonId?: string;
}

interface PersonEditorModalProps {
  lang: LanguageCode;
  archive: FamilyArchive;
  session: UserSession | null;
  mode: EditorModalMode;
  onClose: () => void;
  onSubmit: (submission: PersonEditorSubmission) => void;
  onDeletePerson?: (personId: string) => Promise<void> | void;
}

function emptyDraft(): PersonDraft {
  return {
    name: '',
    gender: 'unspecified',
    birthYear: undefined,
    birthDate: '',
    birthPlace: '',
    isLiving: true,
    deathYear: undefined,
    deathDate: '',
    restingPlace: '',
    occupation: '',
    epitaph: '',
    biography: '',
    translations: {},
    photo: undefined,
    privatePhone: '',
    isExternalFamily: false,
    representativeMobile: '',
    representativeName: '',
  };
}

function hydrateTranslationsFromPerson(person: Person): PersonTranslations {
  const next: PersonTranslations = { ...(person.translations ?? {}) };
  for (const field of TRANSLATABLE_FIELDS) {
    const existingMap = { ...(next[field] ?? {}) };
    const scalar = field === 'name' ? person.name : person[field];
    if (scalar?.trim()) {
      const detected = detectLanguage(scalar);
      if (!existingMap[detected]?.trim()) {
        existingMap[detected] = scalar.trim();
      }
    }
    next[field] = existingMap;
  }
  return next;
}

function draftFromPerson(person: Person): PersonDraft {
  return {
    name: person.name,
    gender: person.gender,
    birthYear: person.birthYear,
    birthDate: person.birthDate ?? '',
    birthPlace: person.birthPlace ?? '',
    isLiving: person.isLiving,
    deathYear: person.deathYear,
    deathDate: person.deathDate ?? '',
    restingPlace: person.restingPlace ?? '',
    occupation: person.occupation ?? '',
    epitaph: person.epitaph ?? '',
    biography: person.biography ?? '',
    translations: hydrateTranslationsFromPerson(person),
    photo: person.photo
      ? { ...person.photo, framing: { ...person.photo.framing } }
      : undefined,
    privatePhone: '',
    isExternalFamily: Boolean(person.isExternalFamily),
    representativeMobile: person.representativeMobile ?? '',
    representativeName: person.representativeName ?? '',
  };
}

function getDualValue(draft: PersonDraft, field: TranslatableField, lang: LanguageCode): string {
  return draft.translations?.[field]?.[lang] ?? '';
}

function withDualFieldUpdate(
  draft: PersonDraft,
  field: TranslatableField,
  targetLang: LanguageCode,
  value: string,
): PersonDraft {
  const currentMap = draft.translations?.[field] ?? {};
  const nextMap = { ...currentMap, [targetLang]: value };
  const nextTranslations: PersonTranslations = {
    ...(draft.translations ?? {}),
    [field]: nextMap,
  };
  const fallbackScalar = (nextMap.en ?? '').trim() || (nextMap.ta ?? '').trim();
  return {
    ...draft,
    [field]: fallbackScalar,
    translations: nextTranslations,
  };
}

function finalizeDraftForSave(
  draft: PersonDraft,
  privatePhone?: string,
  allowRepDesignation = false,
  normalizedRepMobile?: string,
): PersonDraft {
  const cleanedTranslations: PersonTranslations = {};
  for (const field of TRANSLATABLE_FIELDS) {
    const enVal = draft.translations?.[field]?.en?.trim();
    const taVal = draft.translations?.[field]?.ta?.trim();
    if (enVal || taVal) {
      cleanedTranslations[field] = {
        ...(enVal ? { en: enVal } : {}),
        ...(taVal ? { ta: taVal } : {}),
      };
    }
  }
  const primaryScalar = (field: TranslatableField) =>
    cleanedTranslations[field]?.ta || cleanedTranslations[field]?.en;

  return {
    ...draft,
    name: primaryScalar('name') ?? draft.name.trim(),
    birthPlace: primaryScalar('birthPlace'),
    restingPlace: draft.isLiving ? undefined : primaryScalar('restingPlace'),
    occupation: primaryScalar('occupation'),
    epitaph: primaryScalar('epitaph'),
    biography: primaryScalar('biography'),
    translations: cleanedTranslations,
    privatePhone,
    isExternalFamily: allowRepDesignation ? Boolean(draft.isExternalFamily) : undefined,
    representativeMobile: allowRepDesignation ? normalizedRepMobile : undefined,
    representativeName:
      allowRepDesignation && normalizedRepMobile
        ? draft.representativeName?.trim() || undefined
        : undefined,
  };
}

export const PersonEditorModal: React.FC<PersonEditorModalProps> = ({
  lang,
  archive,
  session,
  mode,
  onClose,
  onSubmit,
  onDeletePerson,
}) => {
  const t = getTranslations(lang);
  const isAdmin = isAdminSession(session);
  const canAssignRep = canDesignateRepresentative(session);

  const existingPerson = mode.kind === 'edit' ? archive.people[mode.personId] : undefined;
  const anchorPerson =
    mode.kind === 'add-spouse'
      ? archive.people[mode.personId]
      : mode.kind === 'add-child'
        ? archive.people[mode.parentId]
        : mode.kind === 'add-parents'
          ? archive.people[mode.childId]
          : mode.kind === 'add-sibling'
            ? archive.people[mode.personId]
            : undefined;

  const existingParentUnion =
    mode.kind === 'add-parents' && anchorPerson?.parentUnionId
      ? archive.unions[anchorPerson.parentUnionId]
      : undefined;
  const alreadyHasOneParent = Boolean(
    existingParentUnion && existingParentUnion.partnerIds.length === 1,
  );
  const existingSingleParent =
    alreadyHasOneParent && existingParentUnion?.partnerIds[0]
      ? archive.people[existingParentUnion.partnerIds[0]]
      : undefined;
  const singleRemainingIsMother =
    alreadyHasOneParent && existingSingleParent?.gender === 'male';

  const [tab, setTab] = useState<'create' | 'link'>('create');
  const [draft, setDraft] = useState<PersonDraft>(() => {
    if (existingPerson) return draftFromPerson(existingPerson);
    const base = emptyDraft();
    if (mode.kind === 'add-spouse' && anchorPerson) {
      const opposite = getOppositeBinaryGender(anchorPerson.gender);
      if (opposite) base.gender = opposite;
    } else if (mode.kind === 'add-parents') {
      base.gender = singleRemainingIsMother ? 'female' : 'male';
    }
    return base;
  });
  const [manualTamilFields, setManualTamilFields] = useState<Set<TranslatableField>>(
    () => new Set(),
  );
  const [manualUnionLocTa, setManualUnionLocTa] = useState(false);
  const [dateTouched, setDateTouched] = useState(false);
  const [loadedPhoneRecord, setLoadedPhoneRecord] = useState<PrivatePhoneRecord | undefined>(
    undefined,
  );
  const [phoneEdited, setPhoneEdited] = useState(false);

  const existingPersonIdForPhone = existingPerson?.id;
  useEffect(() => {
    let active = true;
    if (!existingPersonIdForPhone) return;
    void getPrivatePhone(existingPersonIdForPhone).then((rec) => {
      if (active && rec) {
        setLoadedPhoneRecord(rec);
      }
    });
    return () => {
      active = false;
    };
  }, [existingPersonIdForPhone]);

  const canSeePrivatePhoneField =
    mode.kind !== 'edit' ||
    canAccessPrivatePhone(session, existingPerson, loadedPhoneRecord);

  const displayedPrivatePhone = phoneEdited
    ? draft.privatePhone ?? ''
    : loadedPhoneRecord?.phoneE164 ?? draft.privatePhone ?? '';

  const [includeSecondParent, setIncludeSecondParent] = useState(
    mode.kind === 'add-parents' && !alreadyHasOneParent,
  );
  const [secondParentDraft, setSecondParentDraft] = useState<PersonDraft>(() => {
    const base = emptyDraft();
    if (mode.kind === 'add-parents') {
      base.gender = 'female';
    }
    return base;
  });

  const [unionKind, setUnionKind] = useState<UnionKind>('marriage');
  const [unionStartYear, setUnionStartYear] = useState<string>('');
  const [unionLocationEn, setUnionLocationEn] = useState<string>('');
  const [unionLocationTa, setUnionLocationTa] = useState<string>('');

  const [linkQuery, setLinkQuery] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState<string>('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingProfile, setDeletingProfile] = useState(false);

  const editDeleteEligibility = useMemo(
    () =>
      mode.kind === 'edit' ? evaluatePersonDeletionEligibility(archive, mode.personId) : null,
    [archive, mode],
  );
  const [autoTranslating, setAutoTranslating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [semanticRevision, setSemanticRevision] = useState(0);
  const attemptedSemanticRef = useRef<Set<string>>(new Set());
  const committedEnPrefixRef = useRef<Record<string, string>>({});
  const secondParentNameInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  const canLinkExisting =
    mode.kind === 'add-spouse' ||
    mode.kind === 'add-child' ||
    mode.kind === 'add-parents' ||
    mode.kind === 'add-sibling';

  const linkableCandidates = useMemo(() => {
    if (!canLinkExisting || !anchorPerson) return [];
    const q = linkQuery.trim().toLowerCase();
    const existingSiblingIds =
      mode.kind === 'add-sibling'
        ? new Set(getSiblingsOf(archive, anchorPerson.id).map((s) => s.id))
        : null;
    const anchorHasParents =
      mode.kind === 'add-sibling' ? getParentsOf(archive, anchorPerson.id).length > 0 : false;
    return Object.values(archive.people)
      .filter((candidate) => {
        if (candidate.id === anchorPerson.id) return false;
        if (mode.kind === 'add-spouse') {
          if (
            isAncestorOf(archive, candidate.id, anchorPerson.id) ||
            isAncestorOf(archive, anchorPerson.id, candidate.id)
          ) {
            return false;
          }
        } else if (mode.kind === 'add-child') {
          if (isAncestorOf(archive, candidate.id, anchorPerson.id)) return false;
        } else if (mode.kind === 'add-parents') {
          if (isAncestorOf(archive, anchorPerson.id, candidate.id)) return false;
          if (existingParentUnion?.partnerIds.includes(candidate.id)) return false;
        } else if (mode.kind === 'add-sibling') {
          if (existingSiblingIds?.has(candidate.id)) return false;
          if (
            isAncestorOf(archive, candidate.id, anchorPerson.id) ||
            isAncestorOf(archive, anchorPerson.id, candidate.id)
          ) {
            return false;
          }
          if (anchorHasParents && getParentsOf(archive, candidate.id).length > 0) {
            return false;
          }
        }
        if (!q) return true;
        const searchable = [
          formatFullName(candidate, 'en'),
          formatFullName(candidate, 'ta'),
          candidate.translations?.birthPlace?.en,
          candidate.translations?.birthPlace?.ta,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return searchable.includes(q);
      })
      .sort((a, b) => formatFullName(a, lang).localeCompare(formatFullName(b, lang)));
  }, [archive, anchorPerson, canLinkExisting, existingParentUnion, lang, linkQuery, mode.kind]);

  const titleText = (() => {
    switch (mode.kind) {
      case 'root':
        return t.titleRoot;
      case 'edit':
        return t.titleEdit(formatFullName(existingPerson!, lang));
      case 'add-spouse':
        return t.titleAddSpouse(anchorPerson ? formatFullName(anchorPerson, lang) : '');
      case 'add-child':
        return t.titleAddChild(anchorPerson ? formatFullName(anchorPerson, lang) : '');
      case 'add-parents':
        return alreadyHasOneParent
          ? t.titleAddSecondParent(anchorPerson ? formatFullName(anchorPerson, lang) : '')
          : t.titleAddParents(anchorPerson ? formatFullName(anchorPerson, lang) : '');
      case 'add-sibling':
        return t.titleAddSibling(anchorPerson ? formatFullName(anchorPerson, lang) : '');
    }
  })();

  const handleAutoTranslateMissingPairs = async () => {
    setAutoTranslating(true);
    try {
      const cleaned = finalizeDraftForSave(draft);
      const enriched = await enrichDraftWithBilingualTranslations(cleaned);
      setDraft((prev) => ({
        ...prev,
        name: enriched.name,
        birthPlace: enriched.birthPlace ?? '',
        restingPlace: enriched.restingPlace ?? '',
        occupation: enriched.occupation ?? '',
        epitaph: enriched.epitaph ?? '',
        biography: enriched.biography ?? '',
        translations: enriched.translations,
      }));
      if (includeSecondParent && (secondParentDraft.translations?.name?.en || secondParentDraft.translations?.name?.ta)) {
        const p2Cleaned = finalizeDraftForSave(secondParentDraft);
        const p2Enriched = await enrichDraftWithBilingualTranslations(p2Cleaned);
        setSecondParentDraft((prev) => ({
          ...prev,
          name: p2Enriched.name,
          translations: p2Enriched.translations,
        }));
      }
    } finally {
      setAutoTranslating(false);
    }
  };

  const chronology = useMemo(() => validateBirthPassingChronology(draft, lang), [draft, lang]);
  const showDateChronologyError =
    !chronology.valid &&
    (dateTouched ||
      Boolean(formError) ||
      (draft.deathYear !== undefined && draft.deathYear >= 1000) ||
      Boolean(draft.deathDate?.trim()));

  const hasUnionBlock =
    mode.kind === 'add-spouse' ||
    (mode.kind === 'add-parents' && !alreadyHasOneParent && includeSecondParent);

  const linguisticErrors = useMemo(() => {
    void semanticRevision;
    return validatePersonDraftLinguisticSync(
      draft,
      {
        secondParentDraft,
        includeSecondParent:
          mode.kind === 'add-parents' && !alreadyHasOneParent && includeSecondParent,
        unionLocationEn: hasUnionBlock ? unionLocationEn : undefined,
        unionLocationTa: hasUnionBlock ? unionLocationTa : undefined,
      },
      lang,
    );
  }, [
    draft,
    secondParentDraft,
    mode.kind,
    alreadyHasOneParent,
    includeSecondParent,
    hasUnionBlock,
    unionLocationEn,
    unionLocationTa,
    lang,
    semanticRevision,
  ]);

  useEffect(() => {
    void semanticRevision;
    const pairs: Array<{ key: string; en: string; ta: string; ctx: 'occupation' | 'biography' }> = [];
    const enqueueIfNeeded = (en: string, ta: string, ctx: 'occupation' | 'biography') => {
      if (!en || !ta) return;
      const cacheId = `${ctx}:${en}::${ta}`;
      if (attemptedSemanticRef.current.has(cacheId)) return;
      const check = validateCrossLingualPair(en, ta, ctx, lang);
      if (check.needsLiveVerification || (!check.valid && !check.suggestedTamil)) {
        pairs.push({ key: cacheId, en, ta, ctx });
      }
    };
    enqueueIfNeeded(
      draft.translations?.occupation?.en?.trim() ?? '',
      draft.translations?.occupation?.ta?.trim() ?? '',
      'occupation',
    );
    enqueueIfNeeded(
      draft.translations?.biography?.en?.trim() ?? '',
      draft.translations?.biography?.ta?.trim() ?? '',
      'biography',
    );
    if (pairs.length === 0) return;

    let active = true;
    const timer = setTimeout(() => {
      for (const p of pairs) attemptedSemanticRef.current.add(p.key);
      void Promise.all(
        pairs.flatMap(({ en, ta, ctx }) => [
          translateTextBilingual(en, 'ta', ctx),
          translateTextBilingual(ta, 'en', ctx),
        ]),
      ).then(() => {
        if (active) setSemanticRevision((r) => r + 1);
      });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    draft.translations?.occupation?.en,
    draft.translations?.occupation?.ta,
    draft.translations?.biography?.en,
    draft.translations?.biography?.ta,
    lang,
    semanticRevision,
  ]);

  const hasCreateLinguisticErrors =
    Boolean(linguisticErrors.name) ||
    Boolean(linguisticErrors.birthPlace) ||
    Boolean(linguisticErrors.restingPlace) ||
    Boolean(linguisticErrors.occupation) ||
    Boolean(linguisticErrors.biography) ||
    Boolean(linguisticErrors.secondParentName) ||
    Boolean(linguisticErrors.unionLocation);
  const hasUnionLocError = Boolean(linguisticErrors.unionLocation);

  function mapFieldToContext(field: TranslatableField): TranslationFieldContext {
    if (field === 'name') return 'name';
    if (field === 'birthPlace' || field === 'restingPlace') return 'location';
    if (field === 'occupation') return 'occupation';
    if (field === 'epitaph') return 'epitaph';
    return 'biography';
  }

  const handleTamilBufferTyping = (
    field: TranslatableField,
    buffer: string,
    prevBuffer = '',
  ) => {
    const currentTa = getDualValue(draft, field, 'ta');
    const currentEn = getDualValue(draft, field, 'en');
    if (prevBuffer === '' && buffer.length > 0) {
      committedEnPrefixRef.current[field] = currentTa.trim() ? currentEn.trim() : '';
    }
    const baseEn = committedEnPrefixRef.current[field] ?? '';
    const formattedWord =
      field === 'name' && /^[a-z]/.test(buffer)
        ? buffer.charAt(0).toUpperCase() + buffer.slice(1)
        : buffer;
    const nextEn = buffer
      ? baseEn
        ? `${baseEn} ${formattedWord}`.trim()
        : formattedWord
      : baseEn;
    setDraft((prev) => withDualFieldUpdate(prev, field, 'en', nextEn));
  };

  const handleTamilCommit = (field: TranslatableField, taWord: string, latinWord: string) => {
    const ctx = mapFieldToContext(field);
    const enResolved = resolveCommittedEnglishWord(taWord, latinWord, ctx);
    const baseEn = committedEnPrefixRef.current[field] ?? '';
    const nextEn = baseEn ? `${baseEn} ${enResolved}`.trim() : enResolved;
    committedEnPrefixRef.current[field] = nextEn;
    setDraft((prev) => withDualFieldUpdate(prev, field, 'en', nextEn));
  };

  const handleAcceptCompanionField = (field: TranslatableField, taText: string) => {
    setManualTamilFields((prev) => {
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
    setDraft((prev) => withDualFieldUpdate(prev, field, 'ta', taText));
  };

  const handleManualTamilUpdate = (
    field: TranslatableField,
    val: string,
    meta?: { fromLatinCommit?: boolean },
  ) => {
    setManualTamilFields((prev) => {
      const next = new Set(prev);
      if (val.trim()) next.add(field);
      else next.delete(field);
      return next;
    });
    const ctx = mapFieldToContext(field);
    const reflectedEn =
      !meta?.fromLatinCommit && val.trim() ? translateTamilToEnglish(val, ctx) : '';
    if (!meta?.fromLatinCommit) {
      if (val.trim() && reflectedEn) {
        committedEnPrefixRef.current[field] = reflectedEn;
      } else if (!val.trim()) {
        committedEnPrefixRef.current[field] = '';
      }
    }
    setDraft((prev) => {
      let next = withDualFieldUpdate(prev, field, 'ta', val);
      if (!meta?.fromLatinCommit && reflectedEn) {
        next = withDualFieldUpdate(next, field, 'en', reflectedEn);
      }
      return next;
    });
  };

  const handleEnglishUpdate = (field: TranslatableField, val: string) => {
    committedEnPrefixRef.current[field] = val.trim();
    const ctx = mapFieldToContext(field);
    const translatedTa = val.trim() ? translateEnglishToTamil(val, ctx) : '';
    setDraft((prev) => {
      let next = withDualFieldUpdate(prev, field, 'en', val);
      if (translatedTa && !manualTamilFields.has(field)) {
        next = withDualFieldUpdate(next, field, 'ta', translatedTa);
      }
      return next;
    });
  };

  const toTranslationContext = (
    field: TranslatableField,
  ): 'name' | 'location' | 'occupation' | 'biography' => {
    if (field === 'birthPlace' || field === 'restingPlace') return 'location';
    if (field === 'epitaph') return 'biography';
    return field;
  };

  const handleUnionLocBufferTyping = (buffer: string, prevBuffer = '') => {
    if (prevBuffer === '' && buffer.length > 0) {
      committedEnPrefixRef.current.unionLocation = unionLocationTa.trim()
        ? unionLocationEn.trim()
        : '';
    }
    const baseEn = committedEnPrefixRef.current.unionLocation ?? '';
    if (!buffer) {
      setUnionLocationEn(baseEn);
      return;
    }
    const combinedEn = baseEn ? `${baseEn} ${buffer}`.trim() : buffer;
    setUnionLocationEn(combinedEn);
  };

  const handleUnionLocCommit = (taWord: string, latinWord: string) => {
    const enResolved = resolveCommittedEnglishWord(taWord, latinWord, 'location');
    const baseEn = committedEnPrefixRef.current.unionLocation ?? '';
    const nextEn = baseEn ? `${baseEn} ${enResolved}`.trim() : enResolved;
    committedEnPrefixRef.current.unionLocation = nextEn;
    setUnionLocationEn(nextEn);
  };

  const handleUnionLocTamilUpdate = (
    val: string,
    meta?: { fromLatinCommit?: boolean },
  ) => {
    setManualUnionLocTa(Boolean(val.trim()));
    setUnionLocationTa(val);
    if (meta?.fromLatinCommit) return;
    if (val.trim()) {
      const reflected = translateTamilToEnglish(val, 'location');
      if (reflected) {
        committedEnPrefixRef.current.unionLocation = reflected;
        setUnionLocationEn(reflected);
      }
    } else {
      committedEnPrefixRef.current.unionLocation = '';
    }
  };

  const handleUnionLocEnglishUpdate = (val: string) => {
    committedEnPrefixRef.current.unionLocation = val.trim();
    setUnionLocationEn(val);
    if (val.trim() && !manualUnionLocTa) {
      const translated = translateEnglishToTamil(val, 'location');
      if (translated) setUnionLocationTa(translated);
    }
  };

  const getSingleAutoFieldValue = (
    targetDraft: PersonDraft,
    field: TranslatableField,
  ): string => {
    const primary = getDualValue(targetDraft, field, lang);
    if (primary) return primary;
    const alt = getDualValue(targetDraft, field, lang === 'ta' ? 'en' : 'ta');
    if (alt) return alt;
    const scalar = targetDraft[field];
    return typeof scalar === 'string' ? scalar : '';
  };

  const handleSingleAutoFieldChange = (
    field: TranslatableField,
    value: string,
    target: 'primary' | 'secondParent' = 'primary',
    meta?: { fromLatinCommit?: boolean },
  ) => {
    const ctx = toTranslationContext(field);
    const detected = detectLanguage(value);
    const taValue = detected === 'ta' ? value : translateEnglishToTamil(value, ctx);
    const enValue = detected === 'ta' ? translateTamilToEnglish(value, ctx) : value;
    const updater = (prev: PersonDraft): PersonDraft => {
      const prevMap = prev.translations?.[field] ?? {};
      const nextEn = meta?.fromLatinCommit ? prevMap.en ?? enValue : enValue;
      const nextTa = detected === 'ta' ? value : taValue;
      const nextTranslations: PersonTranslations = {
        ...(prev.translations ?? {}),
        [field]: { ta: nextTa, en: nextEn },
      };
      const scalar = (nextEn || '').trim() || (nextTa || '').trim();
      return {
        ...prev,
        [field]: scalar,
        translations: nextTranslations,
      };
    };
    if (target === 'secondParent') {
      setSecondParentDraft(updater);
    } else {
      setDraft(updater);
    }
  };

  const handleSingleAutoFieldCommit = (
    field: TranslatableField,
    taWord: string,
    latinWord: string,
    target: 'primary' | 'secondParent' = 'primary',
  ) => {
    const enResolved = resolveCommittedEnglishWord(
      taWord,
      latinWord,
      toTranslationContext(field),
    );
    const baseKey = target === 'secondParent' ? `secondParent_${field}` : field;
    const baseEn = committedEnPrefixRef.current[baseKey] ?? '';
    const nextEn = baseEn ? `${baseEn} ${enResolved}`.trim() : enResolved;
    committedEnPrefixRef.current[baseKey] = nextEn;

    const updater = (prev: PersonDraft): PersonDraft => {
      const currentTa = (prev.translations?.[field]?.ta ?? '').trim();
      const nextTranslations: PersonTranslations = {
        ...(prev.translations ?? {}),
        [field]: { ta: currentTa, en: nextEn },
      };
      return {
        ...prev,
        [field]: nextEn || currentTa,
        translations: nextTranslations,
      };
    };
    if (target === 'secondParent') {
      setSecondParentDraft(updater);
    } else {
      setDraft(updater);
    }
  };

  const renderLinguisticError = (
    key: string,
    testIdSuffix: string,
    onSync: (suggested: string) => void,
  ) => {
    const err = linguisticErrors[key];
    if (!err) return null;
    return (
      <div
        className="field-error-row"
        data-testid={`semantic-mismatch-error-${testIdSuffix}`}
        role="alert"
      >
        <span className="field-error">{err.errorMessage}</span>
        {err.suggestedTamil && (
          <button
            type="button"
            className="btn-sync-pill"
            data-testid={`semantic-sync-btn-${testIdSuffix}`}
            onClick={() => onSync(err.suggestedTamil!)}
          >
            {lang === 'ta' ? 'ஒத்திசை:' : 'Sync:'} {err.suggestedTamil}
          </button>
        )}
      </div>
    );
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (tab === 'create' && !chronology.valid) {
      setDateTouched(true);
      setFormError(
        chronology.errorMessage ??
          (lang === 'ta'
            ? 'மறைவு தேதி பிறப்பு தேதியை விடக் குறைவாக இருக்கக் கூடாது.'
            : 'Passing year/date must be greater than or equal to Birth year/date.'),
      );
      return;
    }

    if (tab === 'create' && hasCreateLinguisticErrors) {
      const firstErr = Object.values(linguisticErrors)[0];
      setFormError(
        firstErr?.errorMessage ??
          (lang === 'ta'
            ? 'ஆங்கிலம் மற்றும் தமிழ் உள்ளீடுகள் ஒத்திசைவாக இருக்க வேண்டும்.'
            : 'English and Tamil entries must match before saving.'),
      );
      return;
    }

    if (tab === 'link' && hasUnionLocError) {
      setFormError(linguisticErrors.unionLocation.errorMessage ?? null);
      return;
    }

    const parsedYear = unionStartYear.trim() ? Number(unionStartYear.trim()) : undefined;
    const uLocEn = unionLocationEn.trim();
    const uLocTa = unionLocationTa.trim();
    const unionDraft: UnionDraft = {
      kind: unionKind,
      startYear: Number.isFinite(parsedYear) ? parsedYear : undefined,
      location: uLocEn || uLocTa || undefined,
      translations:
        uLocEn || uLocTa
          ? {
              location: {
                ...(uLocEn ? { en: uLocEn } : {}),
                ...(uLocTa ? { ta: uLocTa } : {}),
              },
            }
          : undefined,
    };

    if (tab === 'link' && canLinkExisting) {
      if (!selectedExistingId) {
        setFormError(t.searchExistingLabel);
        return;
      }
      onSubmit({
        mode,
        action: 'link',
        existingPersonId: selectedExistingId,
        unionDraft,
      });
      return;
    }

    const nameEn = getDualValue(draft, 'name', 'en').trim();
    const nameTa = getDualValue(draft, 'name', 'ta').trim();
    if (!nameEn && !nameTa) {
      setFormError(
        lang === 'ta'
          ? 'ஆங்கிலம் அல்லது தமிழில் பெயர் அவசியம்.'
          : 'Please enter a full name in English or Tamil.',
      );
      return;
    }

    const p2NameEn = getDualValue(secondParentDraft, 'name', 'en').trim();
    const p2NameTa = getDualValue(secondParentDraft, 'name', 'ta').trim();
    if (
      mode.kind === 'add-parents' &&
      !alreadyHasOneParent &&
      includeSecondParent &&
      !p2NameEn &&
      !p2NameTa
    ) {
      setFormError(
        lang === 'ta'
          ? 'இரண்டாம் பெற்றோரின் பெயரை உள்ளிடவும்.'
          : 'Provide a name for the second parent or uncheck "Include Second Parent".',
      );
      return;
    }

    let normalizedRepMobile: string | undefined;
    const rawRepMobile = draft.representativeMobile?.trim();
    if (canAssignRep && rawRepMobile) {
      try {
        normalizedRepMobile = normalizeMobileE164(rawRepMobile);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Enter a valid representative mobile number.');
        return;
      }
    }

    const finalPrimaryDraft = finalizeDraftForSave(
      draft,
      canSeePrivatePhoneField ? displayedPrivatePhone.trim() || undefined : undefined,
      canAssignRep,
      normalizedRepMobile,
    );
    const finalSecondParentDraft =
      mode.kind === 'add-parents' && !alreadyHasOneParent && includeSecondParent
        ? finalizeDraftForSave(secondParentDraft)
        : undefined;

    onSubmit({
      mode,
      action: 'create',
      primaryDraft: finalPrimaryDraft,
      secondParentDraft: finalSecondParentDraft,
      unionDraft,
    });
  };

  const initials = getInitials(
    {
      id: 'preview',
      name: draft.name,
      translations: draft.translations,
      gender: draft.gender,
      isLiving: draft.isLiving,
      unionIds: [],
      createdByMobile: '',
      createdAt: 0,
      updatedAt: 0,
    },
    lang,
  );

  const submitLabel = !isAdmin
    ? t.submitForAdminApproval
    : tab === 'link'
      ? t.linkIndividual
      : mode.kind === 'edit'
        ? t.saveChanges
        : t.addToArchive;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={titleText}>
      <div className="editor-modal editor-modal--bilingual" onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal__header">
          <div>
            <span className="eyebrow">{t.registryEyebrow}</span>
            <h2 className="editor-modal__title">{titleText}</h2>
          </div>
          <div className="editor-header-actions">
            {tab === 'create' && (
              <button
                type="button"
                data-testid="auto-translate-draft-btn"
                className="btn btn--secondary btn--sm"
                onClick={() => void handleAutoTranslateMissingPairs()}
                disabled={autoTranslating}
              >
                <Languages size={13} strokeWidth={1.6} className="brass-icon" />
                {autoTranslating ? t.translatingFieldsLabel : t.autoTranslatePair}
              </button>
            )}
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeLabel}>
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {canLinkExisting && (
          <div className="editor-tabs">
            <button
              type="button"
              className={`editor-tab ${tab === 'create' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('create');
                setFormError(null);
              }}
            >
              <UserPlus size={14} strokeWidth={1.5} />
              {t.createNewProfile}
            </button>
            <button
              type="button"
              className={`editor-tab ${tab === 'link' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('link');
                setFormError(null);
              }}
            >
              <Link2 size={14} strokeWidth={1.5} />
              {t.linkExistingProfile}
            </button>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="editor-form">
          {tab === 'create' ? (
            <div className="editor-columns">
              <div className="editor-col-portrait">
                <h3 className="section-label">{t.archivalPortrait}</h3>
                <PortraitFramingStudio
                  lang={lang}
                  photo={draft.photo}
                  initials={initials}
                  onChange={(photo) => setDraft((prev) => ({ ...prev, photo }))}
                />
              </div>

              <div className="editor-col-fields">
                {mode.kind === 'add-parents' ? (
                  <>
                    {/* Father's Section: Father's Name + Gender + Birth Year + DOB (DD-MM-YYYY) */}
                    <div className="bilingual-pair-box" data-testid="father-section">
                      <label className="field">
                        <span>
                          {singleRemainingIsMother
                            ? lang === 'ta'
                              ? 'தாயார் பெயர்'
                              : "Mother's Name"
                            : lang === 'ta'
                              ? 'தந்தை பெயர்'
                              : "Father's Name"}
                        </span>
                        <TransliteratedInput
                          dataTestId="input-name-ta"
                          translitMode={lang === 'ta' ? 'inline-replace' : 'companion-suggest'}
                          fieldContext="name"
                          value={getSingleAutoFieldValue(draft, 'name')}
                          placeholder={
                            singleRemainingIsMother
                              ? lang === 'ta'
                                ? 'தாயார் பெயர்'
                                : "Enter mother's name"
                              : lang === 'ta'
                                ? 'தந்தை பெயர்'
                                : "Enter father's name"
                          }
                          invalid={Boolean(linguisticErrors.name)}
                          onChange={(val, meta) =>
                            handleSingleAutoFieldChange('name', val, 'primary', meta)
                          }
                          onCommitWithLatin={(ta, en) =>
                            handleSingleAutoFieldCommit('name', ta, en, 'primary')
                          }
                          autoFocus
                        />
                      </label>
                      {renderLinguisticError('name', 'name', (s) =>
                        handleAcceptCompanionField('name', s),
                      )}
                      <div className="field-row field-row--3">
                        <div className="field">
                          <span>{t.genderLabel}</span>
                          <GenderTickBox
                            lang={lang}
                            value={draft.gender}
                            compact
                            testIdPrefix="person-gender"
                            onChange={(nextGender) => {
                              setDraft({ ...draft, gender: nextGender });
                              if (includeSecondParent) {
                                const opposite = getOppositeBinaryGender(nextGender);
                                if (opposite) {
                                  setSecondParentDraft((prev) => ({ ...prev, gender: opposite }));
                                }
                              }
                            }}
                          />
                        </div>
                        <label className="field">
                          <span>{t.birthYearLabel}</span>
                          <input
                            type="number"
                            min={1000}
                            max={2100}
                            data-testid="input-birth-year"
                            className={showDateChronologyError ? 'input--invalid' : undefined}
                            value={draft.birthYear ?? ''}
                            placeholder="1949"
                            onBlur={() => setDateTouched(true)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') setDateTouched(true);
                            }}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                birthYear: e.target.value ? Number(e.target.value) : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="field">
                          <span>{t.birthDateLabel}</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={10}
                            data-testid="input-birth-date"
                            className={showDateChronologyError ? 'input--invalid' : undefined}
                            value={draft.birthDate ?? ''}
                            placeholder="DD-MM-YYYY"
                            onBlur={() => setDateTouched(true)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') setDateTouched(true);
                            }}
                            onChange={(e) => {
                              const masked = formatDateMaskInput(e.target.value);
                              const yearMatch = masked.match(/^\d{2}-\d{2}-(\d{4})$/);
                              setDraft({
                                ...draft,
                                birthDate: masked,
                                birthYear:
                                  draft.birthYear ?? (yearMatch ? Number(yearMatch[1]) : undefined),
                              });
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {/* Mother's Section: Mother's Name + Gender + Birth Year */}
                    {!alreadyHasOneParent && (
                      <div className="subpanel-box" data-testid="mother-section">
                        <div className="section-header-row">
                          <label className="checkbox-label">
                            <input
                              type="checkbox"
                              tabIndex={-1}
                              checked={includeSecondParent}
                              onChange={(e) => setIncludeSecondParent(e.target.checked)}
                            />
                            <span>{t.includeSecondParent}</span>
                          </label>
                        </div>

                        {includeSecondParent && (
                          <div className="subpanel-fields">
                            <label className="field">
                              <span>{lang === 'ta' ? 'தாயார் பெயர்' : "Mother's Name"}</span>
                              <TransliteratedInput
                                dataTestId="input-parent2-name-ta"
                                translitMode={lang === 'ta' ? 'inline-replace' : 'companion-suggest'}
                                fieldContext="name"
                                inputElRef={secondParentNameInputRef}
                                value={getSingleAutoFieldValue(secondParentDraft, 'name')}
                                placeholder={lang === 'ta' ? 'தாயார் பெயர்' : "Enter mother's name"}
                                invalid={Boolean(linguisticErrors.secondParentName)}
                                onChange={(val, meta) =>
                                  handleSingleAutoFieldChange('name', val, 'secondParent', meta)
                                }
                                onCommitWithLatin={(ta, en) =>
                                  handleSingleAutoFieldCommit('name', ta, en, 'secondParent')
                                }
                              />
                            </label>
                            {renderLinguisticError('secondParentName', 'parent2-name', (s) => {
                              setSecondParentDraft((prev) =>
                                withDualFieldUpdate(prev, 'name', 'ta', s),
                              );
                            })}
                            <div className="field-row field-row--2">
                              <div className="field">
                                <span>{t.genderLabel}</span>
                                <GenderTickBox
                                  lang={lang}
                                  value={secondParentDraft.gender}
                                  compact
                                  testIdPrefix="second-parent-gender"
                                  onChange={(nextGender) => {
                                    setSecondParentDraft({
                                      ...secondParentDraft,
                                      gender: nextGender,
                                    });
                                    const opposite = getOppositeBinaryGender(nextGender);
                                    if (opposite) {
                                      setDraft((prev) => ({ ...prev, gender: opposite }));
                                    }
                                  }}
                                />
                              </div>
                              <label className="field">
                                <span>{t.birthYearLabel}</span>
                                <input
                                  type="number"
                                  value={secondParentDraft.birthYear ?? ''}
                                  placeholder="1952"
                                  onChange={(e) =>
                                    setSecondParentDraft({
                                      ...secondParentDraft,
                                      birthYear: e.target.value
                                        ? Number(e.target.value)
                                        : undefined,
                                    })
                                  }
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Vertical Birthplace Hierarchy: Father's Birthplace then Mother's Birthplace */}
                    <div className="bilingual-pair-box" data-testid="parents-birthplace-section">
                      <div className="field-row field-row--1">
                        <label className="field">
                          <span>
                            {singleRemainingIsMother
                              ? lang === 'ta'
                                ? 'தாயார் பிறந்த ஊர்'
                                : "Mother's Birthplace"
                              : lang === 'ta'
                                ? 'தந்தை பிறந்த ஊர்'
                                : "Father's Birthplace"}
                          </span>
                          <TransliteratedInput
                            dataTestId="input-location-ta"
                            translitMode={lang === 'ta' ? 'inline-replace' : 'companion-suggest'}
                            fieldContext="birthPlace"
                            value={getSingleAutoFieldValue(draft, 'birthPlace')}
                            placeholder={lang === 'ta' ? 'மதுரை, தமிழ்நாடு' : 'Madurai, Tamil Nadu'}
                            invalid={Boolean(linguisticErrors.birthPlace)}
                            onChange={(val, meta) =>
                              handleSingleAutoFieldChange('birthPlace', val, 'primary', meta)
                            }
                            onCommitWithLatin={(ta, en) =>
                              handleSingleAutoFieldCommit('birthPlace', ta, en, 'primary')
                            }
                          />
                        </label>
                        {!alreadyHasOneParent && includeSecondParent && (
                          <label className="field">
                            <span>{lang === 'ta' ? 'தாயார் பிறந்த ஊர்' : "Mother's Birthplace"}</span>
                            <TransliteratedInput
                              dataTestId="input-parent2-location"
                              translitMode={lang === 'ta' ? 'inline-replace' : 'companion-suggest'}
                              fieldContext="birthPlace"
                              value={getSingleAutoFieldValue(secondParentDraft, 'birthPlace')}
                              placeholder={lang === 'ta' ? 'மதுரை, தமிழ்நாடு' : 'Madurai, Tamil Nadu'}
                              onChange={(val, meta) =>
                                handleSingleAutoFieldChange('birthPlace', val, 'secondParent', meta)
                              }
                              onCommitWithLatin={(ta, en) =>
                                handleSingleAutoFieldCommit('birthPlace', ta, en, 'secondParent')
                              }
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    {/* Single-Box Occupation with Background Auto-Translation */}
                    <div className="bilingual-pair-box" data-testid="parents-occupation-section">
                      <div className="field-row field-row--1">
                        <label className="field">
                          <span>
                            {singleRemainingIsMother
                              ? lang === 'ta'
                                ? 'தாயார் தொழில்'
                                : "Mother's Occupation"
                              : lang === 'ta'
                                ? 'தந்தை தொழில்'
                                : "Father's Occupation"}
                          </span>
                          <TransliteratedInput
                            dataTestId="input-occupation-ta"
                            translitMode={lang === 'ta' ? 'inline-replace' : 'companion-suggest'}
                            fieldContext="occupation"
                            value={getSingleAutoFieldValue(draft, 'occupation')}
                            placeholder={t.occupationPlaceholder}
                            invalid={Boolean(linguisticErrors.occupation)}
                            onChange={(val, meta) =>
                              handleSingleAutoFieldChange('occupation', val, 'primary', meta)
                            }
                            onCommitWithLatin={(ta, en) =>
                              handleSingleAutoFieldCommit('occupation', ta, en, 'primary')
                            }
                          />
                        </label>
                        {!alreadyHasOneParent && includeSecondParent && (
                          <label className="field">
                            <span>{lang === 'ta' ? 'தாயார் தொழில்' : "Mother's Occupation"}</span>
                            <TransliteratedInput
                              dataTestId="input-parent2-occupation"
                              translitMode={lang === 'ta' ? 'inline-replace' : 'companion-suggest'}
                              fieldContext="occupation"
                              value={getSingleAutoFieldValue(secondParentDraft, 'occupation')}
                              placeholder={t.occupationPlaceholder}
                              onChange={(val, meta) =>
                                handleSingleAutoFieldChange('occupation', val, 'secondParent', meta)
                              }
                              onCommitWithLatin={(ta, en) =>
                                handleSingleAutoFieldCommit('occupation', ta, en, 'secondParent')
                              }
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Dual Unified Name Inputs — Tamil Primary First */}
                    <div className="bilingual-pair-box">
                      <div className="section-header-row">
                        <span className="section-label">{t.unifiedNameLabel}</span>
                        <div className="editor-header-actions">
                          <span className="tamil-primary-pill">{t.tamilPrimaryBadge} · {t.spacebarCommitHint}</span>
                        </div>
                      </div>
                      <div className="field-row field-row--2">
                        <label className="field">
                          <span>{t.nameTamilLabel}</span>
                          <TransliteratedInput
                            dataTestId="input-name-ta"
                            translitMode="inline-replace"
                            fieldContext="name"
                            value={getDualValue(draft, 'name', 'ta')}
                            placeholder={t.nameTamilPlaceholder}
                            invalid={Boolean(linguisticErrors.name)}
                            onChange={(val, meta) => handleManualTamilUpdate('name', val, meta)}
                            onLatinBufferChange={(buf, prev) => handleTamilBufferTyping('name', buf, prev)}
                            onCommitWithLatin={(ta, en) => handleTamilCommit('name', ta, en)}
                            autoFocus
                          />
                        </label>
                        <label className="field">
                          <span>{t.nameEnglishLabel}</span>
                          <TransliteratedInput
                            dataTestId="input-name-en"
                            translitMode="companion-suggest"
                            fieldContext="name"
                            value={getDualValue(draft, 'name', 'en')}
                            placeholder={t.nameEnglishPlaceholder}
                            invalid={Boolean(linguisticErrors.name)}
                            companionLocked={manualTamilFields.has('name')}
                            onAcceptCompanion={(taText) =>
                              handleAcceptCompanionField('name', taText)
                            }
                            onChange={(val) => handleEnglishUpdate('name', val)}
                          />
                        </label>
                      </div>
                      {renderLinguisticError('name', 'name', (s) =>
                        handleAcceptCompanionField('name', s),
                      )}
                    </div>

                    {/* Gender + Dates */}
                    <div className="field-row field-row--3">
                      <div className="field">
                        <span>{t.genderLabel}</span>
                        <GenderTickBox
                          lang={lang}
                          value={draft.gender}
                          compact
                          testIdPrefix="person-gender"
                          onChange={(nextGender) => setDraft({ ...draft, gender: nextGender })}
                        />
                      </div>
                      <label className="field">
                        <span>{t.birthYearLabel}</span>
                        <input
                          type="number"
                          min={1000}
                          max={2100}
                          data-testid="input-birth-year"
                          className={showDateChronologyError ? 'input--invalid' : undefined}
                          value={draft.birthYear ?? ''}
                          placeholder="1949"
                          onBlur={() => setDateTouched(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') setDateTouched(true);
                          }}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              birthYear: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>{t.birthDateLabel}</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={10}
                          data-testid="input-birth-date"
                          className={showDateChronologyError ? 'input--invalid' : undefined}
                          value={draft.birthDate ?? ''}
                          placeholder="DD-MM-YYYY"
                          onBlur={() => setDateTouched(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') setDateTouched(true);
                          }}
                          onChange={(e) => {
                            const masked = formatDateMaskInput(e.target.value);
                            const yearMatch = masked.match(/^\d{2}-\d{2}-(\d{4})$/);
                            setDraft({
                              ...draft,
                              birthDate: masked,
                              birthYear:
                                draft.birthYear ?? (yearMatch ? Number(yearMatch[1]) : undefined),
                            });
                          }}
                        />
                      </label>
                    </div>

                    {/* Dual Locations (Birthplace Tamil First) */}
                    <div className="bilingual-pair-box">
                      <span className="section-label">{t.birthPlaceLabel}</span>
                      <div className="field-row field-row--2">
                        <label className="field">
                          <span>{t.birthPlaceTamilLabel}</span>
                          <TransliteratedInput
                            dataTestId="input-location-ta"
                            translitMode="inline-replace"
                            fieldContext="birthPlace"
                            value={getDualValue(draft, 'birthPlace', 'ta')}
                            placeholder="மதுரை, தமிழ்நாடு"
                            invalid={Boolean(linguisticErrors.birthPlace)}
                            onChange={(val, meta) => handleManualTamilUpdate('birthPlace', val, meta)}
                            onLatinBufferChange={(buf, prev) => handleTamilBufferTyping('birthPlace', buf, prev)}
                            onCommitWithLatin={(ta, en) => handleTamilCommit('birthPlace', ta, en)}
                          />
                        </label>
                        <label className="field">
                          <span>{t.birthPlaceEnglishLabel}</span>
                          <TransliteratedInput
                            dataTestId="input-location-en"
                            translitMode="companion-suggest"
                            fieldContext="birthPlace"
                            value={getDualValue(draft, 'birthPlace', 'en')}
                            placeholder="Madurai, Tamil Nadu / Boston"
                            invalid={Boolean(linguisticErrors.birthPlace)}
                            companionLocked={manualTamilFields.has('birthPlace')}
                            onAcceptCompanion={(taText) =>
                              handleAcceptCompanionField('birthPlace', taText)
                            }
                            onChange={(val) => handleEnglishUpdate('birthPlace', val)}
                          />
                        </label>
                      </div>
                      {renderLinguisticError('birthPlace', 'birthplace', (s) =>
                        handleAcceptCompanionField('birthPlace', s),
                      )}
                    </div>

                    {/* Dual Occupation / Calling (Modal Only — Tamil First) */}
                    <div className="bilingual-pair-box">
                      <span className="section-label">{t.occupationFieldLabel}</span>
                      <div className="field-row field-row--2">
                        <label className="field">
                          <span>{t.occupationTamilLabel}</span>
                          <TransliteratedInput
                            dataTestId="input-occupation-ta"
                            translitMode="inline-replace"
                            fieldContext="occupation"
                            value={getDualValue(draft, 'occupation', 'ta')}
                            placeholder={t.occupationTamilPlaceholder}
                            invalid={Boolean(linguisticErrors.occupation)}
                            onChange={(val, meta) => handleManualTamilUpdate('occupation', val, meta)}
                            onLatinBufferChange={(buf, prev) => handleTamilBufferTyping('occupation', buf, prev)}
                            onCommitWithLatin={(ta, en) => handleTamilCommit('occupation', ta, en)}
                          />
                        </label>
                        <label className="field">
                          <span>{t.occupationEnglishLabel}</span>
                          <TransliteratedInput
                            dataTestId="input-occupation-en"
                            translitMode="companion-suggest"
                            fieldContext="occupation"
                            value={getDualValue(draft, 'occupation', 'en')}
                            placeholder={t.occupationPlaceholder}
                            invalid={Boolean(linguisticErrors.occupation)}
                            companionLocked={manualTamilFields.has('occupation')}
                            onAcceptCompanion={(taText) =>
                              handleAcceptCompanionField('occupation', taText)
                            }
                            onChange={(val) => handleEnglishUpdate('occupation', val)}
                          />
                        </label>
                      </div>
                      {renderLinguisticError('occupation', 'occupation', (s) =>
                        handleAcceptCompanionField('occupation', s),
                      )}
                    </div>
                  </>
                )}

                {/* Private Phone Number Field — strictly hidden from public tree view */}
                {canSeePrivatePhoneField && (
                  <div className="subpanel-box private-phone-box">
                    <label className="field">
                      <span className="private-label-row">
                        <Lock size={12} strokeWidth={1.6} className="brass-icon" />
                        {t.privatePhoneLabel}
                      </span>
                      <input
                        type="tel"
                        data-testid="input-private-phone"
                        value={displayedPrivatePhone}
                        placeholder={t.privatePhonePlaceholder}
                        onChange={(e) => {
                          setPhoneEdited(true);
                          setDraft({ ...draft, privatePhone: e.target.value });
                        }}
                      />
                    </label>
                    <span className="rbac-hint">{t.privatePhoneHint}</span>
                  </div>
                )}

                <div className="living-toggle-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      data-testid="checkbox-is-living"
                      checked={draft.isLiving}
                      onChange={(e) => setDraft({ ...draft, isLiving: e.target.checked })}
                    />
                    <span>{t.currentlyLiving}</span>
                  </label>
                </div>

                {!draft.isLiving && (
                  <div className="bilingual-pair-box">
                    <div className="field-row field-row--2">
                      <label className="field">
                        <span>{t.passingYearLabel}</span>
                        <input
                          type="number"
                          min={1000}
                          max={2100}
                          data-testid="input-death-year"
                          className={showDateChronologyError ? 'input--invalid' : undefined}
                          value={draft.deathYear ?? ''}
                          placeholder="2009"
                          onBlur={() => setDateTouched(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') setDateTouched(true);
                          }}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              deathYear: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>{t.passingDateLabel}</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={10}
                          data-testid="input-death-date"
                          className={showDateChronologyError ? 'input--invalid' : undefined}
                          value={draft.deathDate ?? ''}
                          placeholder="DD-MM-YYYY"
                          onBlur={() => setDateTouched(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') setDateTouched(true);
                          }}
                          onChange={(e) => {
                            const masked = formatDateMaskInput(e.target.value);
                            const yearMatch = masked.match(/^\d{2}-\d{2}-(\d{4})$/);
                            setDraft({
                              ...draft,
                              deathDate: masked,
                              deathYear:
                                draft.deathYear ?? (yearMatch ? Number(yearMatch[1]) : undefined),
                            });
                          }}
                        />
                      </label>
                    </div>
                    {showDateChronologyError && chronology.errorMessage && (
                      <p className="field-error" data-testid="date-chronology-error" role="alert">
                        {chronology.errorMessage}
                      </p>
                    )}
                    <div className="field-row field-row--2">
                      <label className="field">
                        <span>{t.restingPlaceTamilLabel}</span>
                        <TransliteratedInput
                          dataTestId="input-resting-ta"
                          translitMode="inline-replace"
                          fieldContext="restingPlace"
                          value={getDualValue(draft, 'restingPlace', 'ta')}
                          placeholder="விருப்பம்"
                          invalid={Boolean(linguisticErrors.restingPlace)}
                          onChange={(val, meta) => handleManualTamilUpdate('restingPlace', val, meta)}
                          onLatinBufferChange={(buf, prev) => handleTamilBufferTyping('restingPlace', buf, prev)}
                          onCommitWithLatin={(ta, en) => handleTamilCommit('restingPlace', ta, en)}
                        />
                      </label>
                      <label className="field">
                        <span>{t.restingPlaceEnglishLabel}</span>
                        <TransliteratedInput
                          dataTestId="input-resting-en"
                          translitMode="companion-suggest"
                          fieldContext="restingPlace"
                          value={getDualValue(draft, 'restingPlace', 'en')}
                          placeholder="Optional"
                          invalid={Boolean(linguisticErrors.restingPlace)}
                          companionLocked={manualTamilFields.has('restingPlace')}
                          onAcceptCompanion={(taText) =>
                            handleAcceptCompanionField('restingPlace', taText)
                          }
                          onChange={(val) => handleEnglishUpdate('restingPlace', val)}
                        />
                      </label>
                    </div>
                    {renderLinguisticError('restingPlace', 'resting-place', (s) =>
                      handleAcceptCompanionField('restingPlace', s),
                    )}
                  </div>
                )}

                {/* Admin-Only External Family Representative Designation */}
                {canAssignRep && (
                  <div className="subpanel-box rep-designation-box" data-testid="rep-designation-panel">
                    <span className="section-label private-label-row">
                      <ShieldCheck size={12} strokeWidth={1.6} className="brass-icon" />
                      {t.repDesignationTitle}
                    </span>
                    <span className="rbac-hint">{t.repDesignationHint}</span>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        data-testid="rep-external-checkbox"
                        checked={Boolean(draft.isExternalFamily)}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            isExternalFamily: e.target.checked,
                          }))
                        }
                      />
                      <span>{t.repExternalBranchLabel}</span>
                    </label>
                    <div className="field-row field-row--2">
                      <label className="field">
                        <span>{t.repMobileLabel}</span>
                        <input
                          type="tel"
                          data-testid="rep-mobile-input"
                          value={draft.representativeMobile ?? ''}
                          placeholder={t.repMobilePlaceholder}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              representativeMobile: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span>{t.repNameLabel}</span>
                        <input
                          type="text"
                          data-testid="rep-name-input"
                          value={draft.representativeName ?? ''}
                          placeholder={t.repNamePlaceholder}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              representativeName: e.target.value,
                            }))
                          }
                        />
                      </label>
                    </div>
                  </div>
                )}

                {(mode.kind === 'add-spouse' ||
                  (mode.kind === 'add-parents' && includeSecondParent)) && (
                  <div className="subpanel-box">
                    <span className="section-label">{t.unionRecordLabel}</span>
                    <div className="field-row field-row--2">
                      <label className="field">
                        <span>{t.unionTypeLabel}</span>
                        <select
                          value={unionKind}
                          onChange={(e) => setUnionKind(e.target.value as UnionKind)}
                        >
                          <option value="marriage">{t.unionMarriage}</option>
                          <option value="partnership">{t.unionPartnership}</option>
                          <option value="other">{t.unionOther}</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>{t.unionYearLabel}</span>
                        <input
                          type="number"
                          value={unionStartYear}
                          placeholder="1976"
                          onChange={(e) => setUnionStartYear(e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="field-row field-row--2">
                      <label className="field">
                        <span>{t.unionLocationTamilLabel}</span>
                        <TransliteratedInput
                          dataTestId="input-union-location-ta"
                          translitMode="inline-replace"
                          fieldContext="birthPlace"
                          value={unionLocationTa}
                          placeholder="மதுரை"
                          invalid={Boolean(linguisticErrors.unionLocation)}
                          onChange={handleUnionLocTamilUpdate}
                          onLatinBufferChange={handleUnionLocBufferTyping}
                          onCommitWithLatin={handleUnionLocCommit}
                        />
                      </label>
                      <label className="field">
                        <span>{t.unionLocationEnglishLabel}</span>
                        <TransliteratedInput
                          dataTestId="input-union-location-en"
                          translitMode="companion-suggest"
                          fieldContext="birthPlace"
                          value={unionLocationEn}
                          placeholder="Madurai / Boston"
                          invalid={Boolean(linguisticErrors.unionLocation)}
                          companionLocked={manualUnionLocTa}
                          onAcceptCompanion={(taText) => {
                            setManualUnionLocTa(false);
                            setUnionLocationTa(taText);
                          }}
                          onChange={handleUnionLocEnglishUpdate}
                        />
                      </label>
                    </div>
                    {renderLinguisticError('unionLocation', 'union-location', (s) => {
                      setManualUnionLocTa(false);
                      setUnionLocationTa(s);
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="link-existing-pane">
              <label className="field">
                <span>{t.searchExistingLabel}</span>
                <input
                  type="text"
                  value={linkQuery}
                  placeholder={t.searchPlaceholder}
                  onChange={(e) => setLinkQuery(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="link-candidate-list">
                {linkableCandidates.length > 0 ? (
                  linkableCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      className={`link-candidate-item ${
                        selectedExistingId === cand.id ? 'is-selected' : ''
                      }`}
                      onClick={() => setSelectedExistingId(cand.id)}
                    >
                      <PortraitThumb person={cand} size="xs" />
                      <div className="link-candidate-item__info">
                        <strong>{formatFullName(cand, lang)}</strong>
                        <span>{formatLifespan(cand, lang)}</span>
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="empty-inline-note">{t.noEligibleCandidates}</p>
                )}
              </div>

              {mode.kind === 'add-spouse' && (
                <div className="subpanel-box">
                  <span className="section-label">{t.unionRecordLabel}</span>
                  <div className="field-row field-row--2">
                    <label className="field">
                      <span>{t.unionTypeLabel}</span>
                      <select
                        value={unionKind}
                        onChange={(e) => setUnionKind(e.target.value as UnionKind)}
                      >
                        <option value="marriage">{t.unionMarriage}</option>
                        <option value="partnership">{t.unionPartnership}</option>
                        <option value="other">{t.unionOther}</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>{t.unionYearLabel}</span>
                      <input
                        type="number"
                        value={unionStartYear}
                        placeholder="1976"
                        onChange={(e) => setUnionStartYear(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="field-row field-row--2">
                    <label className="field">
                      <span>{t.unionLocationTamilLabel}</span>
                      <TransliteratedInput
                        dataTestId="input-link-union-location-ta"
                        translitMode="inline-replace"
                        fieldContext="birthPlace"
                        value={unionLocationTa}
                        placeholder="விருப்பம்"
                        invalid={Boolean(linguisticErrors.unionLocation)}
                        onChange={handleUnionLocTamilUpdate}
                        onLatinBufferChange={handleUnionLocBufferTyping}
                        onCommitWithLatin={handleUnionLocCommit}
                      />
                    </label>
                    <label className="field">
                      <span>{t.unionLocationEnglishLabel}</span>
                      <TransliteratedInput
                        dataTestId="input-link-union-location-en"
                        translitMode="companion-suggest"
                        fieldContext="birthPlace"
                        value={unionLocationEn}
                        placeholder="Optional"
                        invalid={Boolean(linguisticErrors.unionLocation)}
                        companionLocked={manualUnionLocTa}
                        onAcceptCompanion={(taText) => {
                          setManualUnionLocTa(false);
                          setUnionLocationTa(taText);
                        }}
                        onChange={handleUnionLocEnglishUpdate}
                      />
                    </label>
                  </div>
                  {renderLinguisticError('unionLocation', 'link-union-location', (s) => {
                    setManualUnionLocTa(false);
                    setUnionLocationTa(s);
                  })}
                </div>
              )}
            </div>
          )}

          {formError && <p className="field-error">{formError}</p>}

          <div className="editor-modal__footer">
            {mode.kind === 'edit' && isAdmin && onDeletePerson && (
              <button
                type="button"
                className="btn btn--danger"
                style={{ marginRight: 'auto' }}
                data-testid="editor-delete-person-btn"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 size={14} strokeWidth={1.6} />
                {t.removePerson}
              </button>
            )}
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="editor-submit-btn"
              className="btn btn--brass"
              disabled={
                (tab === 'create' && (!chronology.valid || hasCreateLinguisticErrors)) ||
                (tab === 'link' && hasUnionLocError)
              }
            >
              {submitLabel}
            </button>
          </div>
        </form>
      </div>

      {mode.kind === 'edit' && isAdmin && onDeletePerson && existingPerson && confirmDeleteOpen && (
        <div
          className="modal-backdrop modal-backdrop--nested"
          role="alertdialog"
          aria-modal="true"
          aria-label={t.adminConfirmDeleteTitle}
          data-testid="editor-confirm-delete-modal"
          onClick={() => !deletingProfile && setConfirmDeleteOpen(false)}
        >
          <div className="compact-modal admin-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="editor-modal__header">
              <div className="private-label-row">
                <AlertTriangle size={16} strokeWidth={1.7} className="danger-icon" />
                <h3 className="editor-modal__title">{t.adminConfirmDeleteTitle}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={deletingProfile}
                onClick={() => setConfirmDeleteOpen(false)}
                aria-label={t.closeLabel}
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
            <div className="compact-modal__body">
              <div className="admin-confirm-profile-card">
                <PortraitThumb person={existingPerson} size="md" />
                <div>
                  <strong>{formatFullName(existingPerson, lang)}</strong>
                  <div className="mono-num admin-delete-row__meta">
                    {formatLifespan(existingPerson, lang)}
                  </div>
                </div>
              </div>
              {editDeleteEligibility && !editDeleteEligibility.allowed && (
                <p className="admin-protection-msg" data-testid="editor-delete-override-warning">
                  <AlertTriangle size={12} strokeWidth={1.6} />
                  {editDeleteEligibility.reasonCode === 'has-descendants'
                    ? t.adminOverrideConnectedWarning(editDeleteEligibility.descendantCount)
                    : t.adminOverrideBridgeWarning}
                </p>
              )}
              <p className="field-error">
                {t.adminConfirmDeleteBody(formatFullName(existingPerson, lang))}
              </p>
              <div className="editor-modal__footer">
                <button
                  type="button"
                  className="btn btn--ghost"
                  data-testid="editor-confirm-delete-cancel"
                  disabled={deletingProfile}
                  onClick={() => setConfirmDeleteOpen(false)}
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  data-testid="editor-confirm-delete-execute"
                  disabled={deletingProfile}
                  onClick={() => {
                    setDeletingProfile(true);
                    void Promise.resolve(onDeletePerson(mode.personId))
                      .then(() => {
                        setConfirmDeleteOpen(false);
                        onClose();
                      })
                      .finally(() => setDeletingProfile(false));
                  }}
                >
                  <Trash2 size={13} strokeWidth={1.6} />
                  {t.adminPermanentDeleteBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
