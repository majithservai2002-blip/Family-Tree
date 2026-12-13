import type {
  FamilyArchive,
  GenderCode,
  LanguageCode,
  LineageSets,
  Person,
  PersonDraft,
  Union,
  UnionDraft,
  ViewMode,
  VisibleSubgraph,
} from '../types/lineage';

export const DEFAULT_ADMIN_MOBILE = '+919840000001';

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function formatFullName(person: Person, lang?: LanguageCode): string {
  if (lang) {
    const localized = person.translations?.name?.[lang]?.trim();
    if (localized) return localized;
  }
  return (
    person.name.trim() ||
    person.translations?.name?.en?.trim() ||
    person.translations?.name?.ta?.trim() ||
    'Unnamed Individual'
  );
}

export function formatShortDisplayName(person: Person, lang?: LanguageCode): string {
  if (lang) {
    const localized = person.translations?.name?.[lang]?.trim();
    if (localized) return localized;
  }
  return (
    person.name.trim() ||
    person.translations?.name?.en?.trim() ||
    person.translations?.name?.ta?.trim() ||
    'Unnamed'
  );
}

/**
 * Extracts up to 2 grapheme-safe initials (preserving Tamil combining vowel signs).
 */
export function getInitials(person: Person, lang?: LanguageCode): string {
  const sourceName =
    (lang ? person.translations?.name?.[lang]?.trim() : undefined) ||
    person.name.trim() ||
    person.translations?.name?.en?.trim() ||
    person.translations?.name?.ta?.trim() ||
    '';
  const words = sourceName
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';

  const firstGrapheme = (word: string): string => {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const first = seg.segment(word)[Symbol.iterator]().next();
      if (!first.done && first.value) {
        return first.value.segment.toLocaleUpperCase();
      }
    }
    return Array.from(word)[0]?.toLocaleUpperCase() ?? '';
  };

  if (words.length === 1) {
    return firstGrapheme(words[0]) || '?';
  }
  return `${firstGrapheme(words[0])}${firstGrapheme(words[words.length - 1])}`;
}

export function formatLifespan(person: Person, lang: LanguageCode = 'en'): string {
  const birth =
    person.birthYear !== undefined
      ? String(person.birthYear)
      : extractYearString(person.birthDate);
  const death =
    person.deathYear !== undefined
      ? String(person.deathYear)
      : extractYearString(person.deathDate);

  if (birth && !person.isLiving && death) {
    return `${birth} — ${death}`;
  }
  if (birth && person.isLiving) {
    return lang === 'ta' ? `பிறப்பு ${birth}` : `b. ${birth}`;
  }
  if (birth && !person.isLiving) {
    return `${birth} —`;
  }
  if (!birth && !person.isLiving && death) {
    return lang === 'ta' ? `மறைவு ${death}` : `d. ${death}`;
  }
  if (lang === 'ta') {
    return person.isLiving ? 'வாழ்வில்' : 'தேதி பதிவில்லை';
  }
  return person.isLiving ? 'Living' : 'Dates unrecorded';
}

export function extractYearString(raw?: string): string | undefined {
  if (!raw) return undefined;
  const match = raw.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? match[1] : undefined;
}

export function extractYearNumber(raw?: string): number | undefined {
  const str = extractYearString(raw);
  return str ? Number(str) : undefined;
}

export function createEmptyArchive(
  title = 'Family Heirloom Archive',
  subtitle?: string,
  adminMobile = DEFAULT_ADMIN_MOBILE,
): FamilyArchive {
  return {
    version: 2,
    id: generateId('archive'),
    title,
    subtitle,
    adminMobile,
    people: {},
    unions: {},
    updatedAt: Date.now(),
  };
}

export function getParentsOf(archive: FamilyArchive, personId: string): Person[] {
  const person = archive.people[personId];
  if (!person?.parentUnionId) return [];
  const union = archive.unions[person.parentUnionId];
  if (!union) return [];
  return union.partnerIds
    .map((id) => archive.people[id])
    .filter((p): p is Person => Boolean(p));
}

export function getSpousesOf(archive: FamilyArchive, personId: string): Person[] {
  const person = archive.people[personId];
  if (!person) return [];
  const seen = new Set<string>();
  const result: Person[] = [];
  for (const unionId of person.unionIds) {
    const union = archive.unions[unionId];
    if (!union) continue;
    for (const partnerId of union.partnerIds) {
      if (partnerId !== personId && !seen.has(partnerId)) {
        const partner = archive.people[partnerId];
        if (partner) {
          seen.add(partnerId);
          result.push(partner);
        }
      }
    }
  }
  return result;
}

export function getChildrenOf(archive: FamilyArchive, personId: string): Person[] {
  const person = archive.people[personId];
  if (!person) return [];
  const seen = new Set<string>();
  const result: Person[] = [];
  for (const unionId of person.unionIds) {
    const union = archive.unions[unionId];
    if (!union) continue;
    for (const childId of union.childIds) {
      if (!seen.has(childId)) {
        const child = archive.people[childId];
        if (child) {
          seen.add(childId);
          result.push(child);
        }
      }
    }
  }
  return result;
}

export function getSiblingsOf(archive: FamilyArchive, personId: string): Person[] {
  const person = archive.people[personId];
  if (!person) return [];
  const seen = new Set<string>([personId]);
  const result: Person[] = [];

  if (person.parentUnionId) {
    const parentUnion = archive.unions[person.parentUnionId];
    if (parentUnion) {
      for (const childId of parentUnion.childIds) {
        if (!seen.has(childId) && archive.people[childId]) {
          seen.add(childId);
          result.push(archive.people[childId]);
        }
      }
    }
  }

  for (const parent of getParentsOf(archive, personId)) {
    for (const child of getChildrenOf(archive, parent.id)) {
      if (!seen.has(child.id)) {
        seen.add(child.id);
        result.push(child);
      }
    }
  }
  return result;
}

export function isAncestorOf(
  archive: FamilyArchive,
  candidateAncestorId: string,
  targetPersonId: string,
): boolean {
  if (candidateAncestorId === targetPersonId) return true;
  const visited = new Set<string>([targetPersonId]);
  const queue: string[] = [targetPersonId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const parents = getParentsOf(archive, currentId);
    for (const parent of parents) {
      if (parent.id === candidateAncestorId) return true;
      if (!visited.has(parent.id)) {
        visited.add(parent.id);
        queue.push(parent.id);
      }
    }
  }
  return false;
}

function makePersonRecord(
  draft: PersonDraft,
  now: number,
  actorMobile: string,
  id?: string,
): Person {
  return {
    id: id ?? generateId('person'),
    name:
      draft.name.trim() ||
      draft.translations?.name?.en?.trim() ||
      draft.translations?.name?.ta?.trim() ||
      'Unnamed Individual',
    gender: draft.gender,
    birthYear: draft.birthYear ?? extractYearNumber(draft.birthDate),
    birthDate: draft.birthDate?.trim() || undefined,
    birthPlace: draft.birthPlace?.trim() || undefined,
    isLiving: draft.isLiving,
    deathYear: draft.isLiving ? undefined : (draft.deathYear ?? extractYearNumber(draft.deathDate)),
    deathDate: draft.isLiving ? undefined : draft.deathDate?.trim() || undefined,
    restingPlace: draft.isLiving ? undefined : draft.restingPlace?.trim() || undefined,
    occupation: draft.occupation?.trim() || undefined,
    epitaph: draft.epitaph?.trim() || undefined,
    biography: draft.biography?.trim() || undefined,
    translations: draft.translations,
    photo: draft.photo,
    isExternalFamily: draft.isExternalFamily || undefined,
    representativeMobile: draft.representativeMobile?.trim() || undefined,
    representativeName: draft.representativeName?.trim() || undefined,
    unionIds: [],
    createdByMobile: actorMobile,
    createdAt: now,
    updatedAt: now,
  };
}

function cloneArchive(archive: FamilyArchive): FamilyArchive {
  const people: Record<string, Person> = {};
  for (const [id, person] of Object.entries(archive.people)) {
    people[id] = {
      ...person,
      unionIds: [...person.unionIds],
      photo: person.photo
        ? { ...person.photo, framing: { ...person.photo.framing } }
        : undefined,
    };
  }
  const unions: Record<string, Union> = {};
  for (const [id, union] of Object.entries(archive.unions)) {
    unions[id] = {
      ...union,
      partnerIds: [...union.partnerIds],
      childIds: [...union.childIds],
    };
  }
  return {
    ...archive,
    people,
    unions,
    updatedAt: Date.now(),
  };
}

export function addRootPerson(
  archive: FamilyArchive,
  draft: PersonDraft,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; personId: string } {
  const next = cloneArchive(archive);
  const now = Date.now();
  const person = makePersonRecord(draft, now, actorMobile);
  next.people[person.id] = person;
  if (!next.rootPersonId) {
    next.rootPersonId = person.id;
  }
  return { archive: next, personId: person.id };
}

export function updatePersonProfile(
  archive: FamilyArchive,
  personId: string,
  draft: PersonDraft,
  actorMobile = archive.adminMobile,
): FamilyArchive {
  const existing = archive.people[personId];
  if (!existing) return archive;
  const next = cloneArchive(archive);
  const now = Date.now();
  const updated = makePersonRecord(draft, now, existing.createdByMobile, personId);
  updated.unionIds = [...existing.unionIds];
  updated.parentUnionId = existing.parentUnionId;
  updated.createdAt = existing.createdAt;
  updated.updatedByMobile = actorMobile;
  if (draft.isExternalFamily === undefined) updated.isExternalFamily = existing.isExternalFamily;
  if (draft.representativeMobile === undefined) {
    updated.representativeMobile = existing.representativeMobile;
  }
  if (draft.representativeName === undefined) {
    updated.representativeName = existing.representativeName;
  }
  next.people[personId] = updated;
  return next;
}

export function updateUnionDetails(
  archive: FamilyArchive,
  unionId: string,
  draft: UnionDraft,
): FamilyArchive {
  const existing = archive.unions[unionId];
  if (!existing) return archive;
  const next = cloneArchive(archive);
  next.unions[unionId] = {
    ...existing,
    kind: draft.kind,
    startYear: draft.startYear,
    endYear: draft.endYear,
    location: draft.location?.trim() || undefined,
    notes: draft.notes?.trim() || undefined,
    translations: draft.translations ?? existing.translations,
  };
  return next;
}

export function addSpouse(
  archive: FamilyArchive,
  personId: string,
  spouseDraft: PersonDraft,
  unionDraft: UnionDraft = { kind: 'marriage' },
  attachToUnionId?: string,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; personId: string; unionId: string } {
  const target = archive.people[personId];
  if (!target) {
    throw new Error(`Person not found: ${personId}`);
  }
  const next = cloneArchive(archive);
  const now = Date.now();
  const spouse = makePersonRecord(spouseDraft, now, actorMobile);
  next.people[spouse.id] = spouse;

  let unionId: string;
  if (attachToUnionId && next.unions[attachToUnionId]) {
    const existingUnion = next.unions[attachToUnionId];
    if (existingUnion.partnerIds.length < 2 && existingUnion.partnerIds.includes(personId)) {
      existingUnion.partnerIds.push(spouse.id);
      existingUnion.kind = unionDraft.kind;
      existingUnion.startYear = unionDraft.startYear ?? existingUnion.startYear;
      existingUnion.endYear = unionDraft.endYear ?? existingUnion.endYear;
      existingUnion.location = unionDraft.location?.trim() || existingUnion.location;
      existingUnion.notes = unionDraft.notes?.trim() || existingUnion.notes;
      spouse.unionIds.push(existingUnion.id);
      unionId = existingUnion.id;
      return { archive: next, personId: spouse.id, unionId };
    }
  }

  unionId = generateId('union');
  next.unions[unionId] = {
    id: unionId,
    partnerIds: [personId, spouse.id],
    kind: unionDraft.kind,
    startYear: unionDraft.startYear,
    endYear: unionDraft.endYear,
    location: unionDraft.location?.trim() || undefined,
    notes: unionDraft.notes?.trim() || undefined,
    translations: unionDraft.translations,
    childIds: [],
    createdByMobile: actorMobile,
  };
  next.people[personId].unionIds.push(unionId);
  spouse.unionIds.push(unionId);
  return { archive: next, personId: spouse.id, unionId };
}

export function linkExistingSpouse(
  archive: FamilyArchive,
  personAId: string,
  personBId: string,
  unionDraft: UnionDraft = { kind: 'marriage' },
  attachToUnionId?: string,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; unionId: string } {
  if (personAId === personBId) {
    throw new Error('Cannot link a person as their own spouse.');
  }
  if (!archive.people[personAId] || !archive.people[personBId]) {
    throw new Error('Both individuals must exist in the archive.');
  }
  if (isAncestorOf(archive, personAId, personBId) || isAncestorOf(archive, personBId, personAId)) {
    throw new Error('Cannot form a union between direct ancestors and descendants.');
  }
  for (const union of Object.values(archive.unions)) {
    if (union.partnerIds.includes(personAId) && union.partnerIds.includes(personBId)) {
      return { archive, unionId: union.id };
    }
  }

  const next = cloneArchive(archive);
  if (attachToUnionId && next.unions[attachToUnionId]) {
    const existing = next.unions[attachToUnionId];
    if (existing.partnerIds.length < 2 && existing.partnerIds.includes(personAId)) {
      existing.partnerIds.push(personBId);
      existing.kind = unionDraft.kind;
      existing.startYear = unionDraft.startYear ?? existing.startYear;
      existing.location = unionDraft.location?.trim() || existing.location;
      next.people[personBId].unionIds.push(existing.id);
      return { archive: next, unionId: existing.id };
    }
  }

  const unionId = generateId('union');
  next.unions[unionId] = {
    id: unionId,
    partnerIds: [personAId, personBId],
    kind: unionDraft.kind,
    startYear: unionDraft.startYear,
    endYear: unionDraft.endYear,
    location: unionDraft.location?.trim() || undefined,
    notes: unionDraft.notes?.trim() || undefined,
    translations: unionDraft.translations,
    childIds: [],
    createdByMobile: actorMobile,
  };
  next.people[personAId].unionIds.push(unionId);
  next.people[personBId].unionIds.push(unionId);
  return { archive: next, unionId };
}

export function addChild(
  archive: FamilyArchive,
  parentId: string,
  childDraft: PersonDraft,
  unionId?: string,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; personId: string; unionId: string } {
  const parent = archive.people[parentId];
  if (!parent) {
    throw new Error(`Parent not found: ${parentId}`);
  }
  const next = cloneArchive(archive);
  const now = Date.now();
  const child = makePersonRecord(childDraft, now, actorMobile);

  let targetUnionId = unionId;
  if (!targetUnionId || !next.unions[targetUnionId]) {
    if (next.people[parentId].unionIds.length === 1) {
      targetUnionId = next.people[parentId].unionIds[0];
    } else {
      targetUnionId = generateId('union');
      next.unions[targetUnionId] = {
        id: targetUnionId,
        partnerIds: [parentId],
        kind: 'partnership',
        childIds: [],
        createdByMobile: actorMobile,
      };
      next.people[parentId].unionIds.push(targetUnionId);
    }
  }

  child.parentUnionId = targetUnionId;
  next.people[child.id] = child;
  next.unions[targetUnionId].childIds.push(child.id);
  return { archive: next, personId: child.id, unionId: targetUnionId };
}

export function linkExistingChild(
  archive: FamilyArchive,
  parentId: string,
  childId: string,
  unionId?: string,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; unionId: string } {
  if (parentId === childId) {
    throw new Error('A person cannot be their own child.');
  }
  const parent = archive.people[parentId];
  const child = archive.people[childId];
  if (!parent || !child) {
    throw new Error('Parent and child must exist.');
  }

  const next = cloneArchive(archive);
  let targetUnionId = unionId;
  if (!targetUnionId || !next.unions[targetUnionId]) {
    if (next.people[parentId].unionIds.length === 1) {
      targetUnionId = next.people[parentId].unionIds[0];
    } else {
      targetUnionId = generateId('union');
      next.unions[targetUnionId] = {
        id: targetUnionId,
        partnerIds: [parentId],
        kind: 'partnership',
        childIds: [],
        createdByMobile: actorMobile,
      };
      next.people[parentId].unionIds.push(targetUnionId);
    }
  }

  const targetUnion = next.unions[targetUnionId];
  for (const partnerId of targetUnion.partnerIds) {
    if (isAncestorOf(next, childId, partnerId)) {
      throw new Error('Linking this child would create an impossible ancestral cycle.');
    }
  }

  const previousParentUnionId = next.people[childId].parentUnionId;
  if (previousParentUnionId && next.unions[previousParentUnionId]) {
    const oldUnion = next.unions[previousParentUnionId];
    oldUnion.childIds = oldUnion.childIds.filter((id) => id !== childId);
  }

  next.people[childId].parentUnionId = targetUnionId;
  if (!targetUnion.childIds.includes(childId)) {
    targetUnion.childIds.push(childId);
  }
  return { archive: next, unionId: targetUnionId };
}

export function addParents(
  archive: FamilyArchive,
  childId: string,
  firstParentDraft: PersonDraft,
  secondParentDraft?: PersonDraft,
  unionDraft: UnionDraft = { kind: 'marriage' },
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; parentIds: string[]; unionId: string } {
  const child = archive.people[childId];
  if (!child) {
    throw new Error(`Child not found: ${childId}`);
  }
  const next = cloneArchive(archive);
  const now = Date.now();
  const createdIds: string[] = [];

  if (child.parentUnionId && next.unions[child.parentUnionId]) {
    const existingUnion = next.unions[child.parentUnionId];
    const remainingSlots = 2 - existingUnion.partnerIds.length;
    if (remainingSlots > 0) {
      const p1 = makePersonRecord(firstParentDraft, now, actorMobile);
      p1.unionIds.push(existingUnion.id);
      next.people[p1.id] = p1;
      existingUnion.partnerIds.push(p1.id);
      createdIds.push(p1.id);

      if (secondParentDraft && existingUnion.partnerIds.length < 2) {
        const p2 = makePersonRecord(secondParentDraft, now, actorMobile);
        p2.unionIds.push(existingUnion.id);
        next.people[p2.id] = p2;
        existingUnion.partnerIds.push(p2.id);
        createdIds.push(p2.id);
      }
      return { archive: next, parentIds: createdIds, unionId: existingUnion.id };
    }
    throw new Error('This individual already has two recorded parents in their parental union.');
  }

  const unionId = generateId('union');
  const p1 = makePersonRecord(firstParentDraft, now, actorMobile);
  p1.unionIds.push(unionId);
  next.people[p1.id] = p1;
  createdIds.push(p1.id);

  const partnerIds = [p1.id];
  if (secondParentDraft) {
    const p2 = makePersonRecord(secondParentDraft, now, actorMobile);
    p2.unionIds.push(unionId);
    next.people[p2.id] = p2;
    partnerIds.push(p2.id);
    createdIds.push(p2.id);
  }

  next.unions[unionId] = {
    id: unionId,
    partnerIds,
    kind: unionDraft.kind,
    startYear: unionDraft.startYear,
    endYear: unionDraft.endYear,
    location: unionDraft.location?.trim() || undefined,
    notes: unionDraft.notes?.trim() || undefined,
    translations: unionDraft.translations,
    childIds: [childId],
    createdByMobile: actorMobile,
  };
  next.people[childId].parentUnionId = unionId;

  return { archive: next, parentIds: createdIds, unionId };
}

export function linkExistingParent(
  archive: FamilyArchive,
  childId: string,
  parentId: string,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; unionId: string } {
  if (childId === parentId) {
    throw new Error('A person cannot be their own parent.');
  }
  if (!archive.people[childId] || !archive.people[parentId]) {
    throw new Error('Both individuals must exist.');
  }
  if (isAncestorOf(archive, childId, parentId)) {
    throw new Error('Cannot link a descendant as a parent.');
  }

  const next = cloneArchive(archive);
  const child = next.people[childId];
  if (child.parentUnionId && next.unions[child.parentUnionId]) {
    const union = next.unions[child.parentUnionId];
    if (union.partnerIds.includes(parentId)) {
      return { archive: next, unionId: union.id };
    }
    if (union.partnerIds.length >= 2) {
      throw new Error('This individual already has two parents in their parental union.');
    }
    union.partnerIds.push(parentId);
    if (!next.people[parentId].unionIds.includes(union.id)) {
      next.people[parentId].unionIds.push(union.id);
    }
    return { archive: next, unionId: union.id };
  }

  const unionId = generateId('union');
  next.unions[unionId] = {
    id: unionId,
    partnerIds: [parentId],
    kind: 'partnership',
    childIds: [childId],
    createdByMobile: actorMobile,
  };
  next.people[parentId].unionIds.push(unionId);
  child.parentUnionId = unionId;
  return { archive: next, unionId };
}

export function addSibling(
  archive: FamilyArchive,
  personId: string,
  siblingDraft: PersonDraft,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; personId: string; unionId: string } {
  const person = archive.people[personId];
  if (!person) {
    throw new Error(`Person not found: ${personId}`);
  }
  const next = cloneArchive(archive);
  const now = Date.now();
  const sibling = makePersonRecord(siblingDraft, now, actorMobile);

  let parentUnionId = person.parentUnionId;
  if (!parentUnionId || !next.unions[parentUnionId]) {
    parentUnionId = generateId('union');
    next.unions[parentUnionId] = {
      id: parentUnionId,
      partnerIds: [],
      kind: 'partnership',
      childIds: [personId],
      createdByMobile: actorMobile,
    };
    next.people[personId].parentUnionId = parentUnionId;
  }

  sibling.parentUnionId = parentUnionId;
  next.people[sibling.id] = sibling;
  next.unions[parentUnionId].childIds.push(sibling.id);
  return { archive: next, personId: sibling.id, unionId: parentUnionId };
}

/**
 * Links an existing parentless individual directly as a sibling even when neither
 * individual has recorded parents, forming or joining a shared sibling union cleanly.
 */
export function linkExistingSibling(
  archive: FamilyArchive,
  personId: string,
  existingSiblingId: string,
  actorMobile = archive.adminMobile,
): { archive: FamilyArchive; unionId: string } {
  if (personId === existingSiblingId) {
    throw new Error('An individual cannot be linked as their own sibling.');
  }
  const person = archive.people[personId];
  const sibling = archive.people[existingSiblingId];
  if (!person || !sibling) {
    throw new Error('Both individuals must exist.');
  }
  if (
    isAncestorOf(archive, personId, existingSiblingId) ||
    isAncestorOf(archive, existingSiblingId, personId)
  ) {
    throw new Error('Cannot link a direct ancestor or descendant as a sibling.');
  }
  if (person.parentUnionId && person.parentUnionId === sibling.parentUnionId) {
    return { archive, unionId: person.parentUnionId };
  }

  const next = cloneArchive(archive);
  const sibParents = getParentsOf(next, existingSiblingId);
  const personParents = getParentsOf(next, personId);
  if (sibParents.length > 0 && personParents.length > 0) {
    throw new Error('Selected individual already belongs to another recorded parental branch.');
  }

  // Prefer attaching into whichever side already has recorded parents, else use/create personId's union
  let targetUnionId: string | undefined;
  let attachId: string;
  if (sibParents.length > 0 && sibling.parentUnionId && personParents.length === 0) {
    targetUnionId = sibling.parentUnionId;
    attachId = personId;
  } else {
    targetUnionId = next.people[personId].parentUnionId;
    attachId = existingSiblingId;
  }

  if (!targetUnionId || !next.unions[targetUnionId]) {
    targetUnionId = generateId('union');
    next.unions[targetUnionId] = {
      id: targetUnionId,
      partnerIds: [],
      kind: 'partnership',
      childIds: [personId],
      createdByMobile: actorMobile,
    };
    next.people[personId].parentUnionId = targetUnionId;
  }

  const prevUnionId = next.people[attachId].parentUnionId;
  if (prevUnionId && prevUnionId !== targetUnionId && next.unions[prevUnionId]) {
    const oldUnion = next.unions[prevUnionId];
    // Transfer any parentless co-siblings into targetUnionId cleanly
    const orphansToMove =
      oldUnion.partnerIds.length === 0 ? [...oldUnion.childIds] : [attachId];
    for (const moveId of orphansToMove) {
      if (next.people[moveId]) {
        next.people[moveId].parentUnionId = targetUnionId;
        if (!next.unions[targetUnionId].childIds.includes(moveId)) {
          next.unions[targetUnionId].childIds.push(moveId);
        }
      }
    }
    if (oldUnion.partnerIds.length === 0) {
      delete next.unions[prevUnionId];
    } else {
      oldUnion.childIds = oldUnion.childIds.filter((id) => id !== attachId);
    }
    return { archive: next, unionId: targetUnionId };
  }

  next.people[attachId].parentUnionId = targetUnionId;
  if (!next.unions[targetUnionId].childIds.includes(attachId)) {
    next.unions[targetUnionId].childIds.push(attachId);
  }
  return { archive: next, unionId: targetUnionId };
}

export function deletePerson(
  archive: FamilyArchive,
  personId: string,
  deletedByMobile?: string,
  recordAudit = true,
): { archive: FamilyArchive; nextFocusId?: string } {
  const target = archive.people[personId];
  if (!target) return { archive, nextFocusId: archive.rootPersonId };

  const fallbackCandidates = [
    ...getSpousesOf(archive, personId),
    ...getParentsOf(archive, personId),
    ...getChildrenOf(archive, personId),
    ...getSiblingsOf(archive, personId),
  ];

  // Count connected descendants before removing links (only when recording deletion audit)
  let descendantCount = 0;
  if (recordAudit) {
    const visitedDesc = new Set<string>();
    const descQueue = getChildrenOf(archive, personId).map((c) => c.id);
    for (const id of descQueue) visitedDesc.add(id);
    while (descQueue.length > 0) {
      const curId = descQueue.shift()!;
      for (const grandChild of getChildrenOf(archive, curId)) {
        if (!visitedDesc.has(grandChild.id)) {
          visitedDesc.add(grandChild.id);
          descQueue.push(grandChild.id);
        }
      }
    }
    descendantCount = visitedDesc.size;
  }

  const next = cloneArchive(archive);
  delete next.people[personId];

  if (target.parentUnionId && next.unions[target.parentUnionId]) {
    const pUnion = next.unions[target.parentUnionId];
    pUnion.childIds = pUnion.childIds.filter((id) => id !== personId);
    if (pUnion.partnerIds.length === 0 && pUnion.childIds.length <= 1) {
      for (const remainingChildId of pUnion.childIds) {
        if (next.people[remainingChildId]) {
          next.people[remainingChildId].parentUnionId = undefined;
        }
      }
      delete next.unions[pUnion.id];
    }
  }

  for (const unionId of target.unionIds) {
    const union = next.unions[unionId];
    if (!union) continue;
    union.partnerIds = union.partnerIds.filter((id) => id !== personId);

    if (union.partnerIds.length === 0 && union.childIds.length === 0) {
      delete next.unions[unionId];
    } else if (union.partnerIds.length === 0 && union.childIds.length === 1) {
      const onlyChildId = union.childIds[0];
      if (next.people[onlyChildId]) {
        next.people[onlyChildId].parentUnionId = undefined;
      }
      delete next.unions[unionId];
    }
  }

  const remainingIds = Object.keys(next.people);
  const nextFocusId =
    fallbackCandidates.find((c) => Boolean(next.people[c.id]))?.id ?? remainingIds[0];

  if (next.rootPersonId === personId) {
    next.rootPersonId = nextFocusId;
  }

  if (recordAudit) {
    const record = {
      id: target.id,
      name: target.name,
      translations: target.translations,
      gender: target.gender,
      birthYear: target.birthYear,
      deathYear: target.deathYear,
      deletedAt: Date.now(),
      deletedByMobile,
      hadConnectedDescendants: descendantCount > 0,
      descendantCount,
    };
    next.deletedPeople = [record, ...(next.deletedPeople ?? [])];
    next.updatedAt = Date.now();
  }

  return { archive: next, nextFocusId };
}

export interface DeletionEligibilityResult {
  allowed: boolean;
  reasonCode?: 'not-found' | 'has-descendants' | 'bridges-lineage';
  descendantCount: number;
  directChildrenCount: number;
}

function countConnectedLineageComponents(archive: FamilyArchive): number {
  const peopleIds = Object.keys(archive.people);
  if (peopleIds.length === 0) return 0;

  const adj = new Map<string, string[]>();
  for (const id of peopleIds) adj.set(id, []);

  for (const union of Object.values(archive.unions)) {
    const partners = union.partnerIds.filter((id) => Boolean(archive.people[id]));
    const children = union.childIds.filter((id) => Boolean(archive.people[id]));

    for (let i = 0; i < partners.length; i++) {
      for (let j = i + 1; j < partners.length; j++) {
        adj.get(partners[i])?.push(partners[j]);
        adj.get(partners[j])?.push(partners[i]);
      }
    }
    for (const pId of partners) {
      for (const cId of children) {
        adj.get(pId)?.push(cId);
        adj.get(cId)?.push(pId);
      }
    }
    if (partners.length === 0 && children.length > 1) {
      for (let i = 1; i < children.length; i++) {
        adj.get(children[0])?.push(children[i]);
        adj.get(children[i])?.push(children[0]);
      }
    }
  }

  const visited = new Set<string>();
  let components = 0;
  for (const startId of peopleIds) {
    if (visited.has(startId)) continue;
    components += 1;
    const queue = [startId];
    visited.add(startId);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nextId of adj.get(cur) ?? []) {
        if (!visited.has(nextId)) {
          visited.add(nextId);
          queue.push(nextId);
        }
      }
    }
  }
  return components;
}

/**
 * Evaluates whether a node is a safe terminal/leaf entry vs a protected branch with
 * dependent descendants or linked ancestral/spouse bridges that would fragment if removed.
 */
export function evaluatePersonDeletionEligibility(
  archive: FamilyArchive,
  personId: string,
): DeletionEligibilityResult {
  const person = archive.people[personId];
  if (!person) {
    return {
      allowed: false,
      reasonCode: 'not-found',
      descendantCount: 0,
      directChildrenCount: 0,
    };
  }

  const directChildren = getChildrenOf(archive, personId);
  const visitedDesc = new Set<string>();
  const descQueue = directChildren.map((c) => c.id);
  for (const id of descQueue) visitedDesc.add(id);
  while (descQueue.length > 0) {
    const curId = descQueue.shift()!;
    for (const grandChild of getChildrenOf(archive, curId)) {
      if (!visitedDesc.has(grandChild.id)) {
        visitedDesc.add(grandChild.id);
        descQueue.push(grandChild.id);
      }
    }
  }

  if (directChildren.length > 0) {
    return {
      allowed: false,
      reasonCode: 'has-descendants',
      descendantCount: visitedDesc.size,
      directChildrenCount: directChildren.length,
    };
  }

  const componentsBefore = countConnectedLineageComponents(archive);
  const simulatedAfter = deletePerson(archive, personId, undefined, false).archive;
  const componentsAfter = countConnectedLineageComponents(simulatedAfter);

  if (componentsAfter > componentsBefore) {
    return {
      allowed: false,
      reasonCode: 'bridges-lineage',
      descendantCount: 0,
      directChildrenCount: 0,
    };
  }

  return {
    allowed: true,
    descendantCount: 0,
    directChildrenCount: 0,
  };
}

export function deleteGuardedPerson(
  archive: FamilyArchive,
  personId: string,
  options?: { allowConnectedOverride?: boolean; deletedByMobile?: string },
): { archive: FamilyArchive; nextFocusId?: string } {
  const eligibility = evaluatePersonDeletionEligibility(archive, personId);
  if (!eligibility.allowed && !options?.allowConnectedOverride) {
    if (eligibility.reasonCode === 'has-descendants') {
      throw new Error(
        `Protected lineage node: ${eligibility.descendantCount} connected descendant(s) depend on this profile. Remove leaf generations first.`,
      );
    }
    if (eligibility.reasonCode === 'bridges-lineage') {
      throw new Error(
        'Protected lineage bridge: deleting this node would orphan linked ancestral branches.',
      );
    }
    throw new Error('Target individual could not be found.');
  }
  return deletePerson(archive, personId, options?.deletedByMobile, true);
}

export function deleteUnion(archive: FamilyArchive, unionId: string): FamilyArchive {
  const union = archive.unions[unionId];
  if (!union) return archive;
  const next = cloneArchive(archive);
  for (const partnerId of union.partnerIds) {
    const p = next.people[partnerId];
    if (p) {
      p.unionIds = p.unionIds.filter((id) => id !== unionId);
    }
  }
  for (const childId of union.childIds) {
    const child = next.people[childId];
    if (child && child.parentUnionId === unionId) {
      child.parentUnionId = undefined;
    }
  }
  delete next.unions[unionId];
  return next;
}

export function computeLineageSets(
  archive: FamilyArchive,
  focusId?: string,
): LineageSets {
  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  const spouses = new Set<string>();
  const siblings = new Set<string>();
  const lineageUnions = new Set<string>();

  if (!focusId || !archive.people[focusId]) {
    return { ancestors, descendants, spouses, siblings, lineageUnions };
  }

  const upQueue: string[] = [focusId];
  const upVisited = new Set<string>([focusId]);
  while (upQueue.length > 0) {
    const curId = upQueue.shift()!;
    const person = archive.people[curId];
    if (!person?.parentUnionId) continue;
    const pUnion = archive.unions[person.parentUnionId];
    if (!pUnion) continue;
    lineageUnions.add(pUnion.id);
    for (const parentId of pUnion.partnerIds) {
      if (archive.people[parentId]) {
        ancestors.add(parentId);
        if (!upVisited.has(parentId)) {
          upVisited.add(parentId);
          upQueue.push(parentId);
        }
      }
    }
  }

  const downQueue: string[] = [focusId];
  const downVisited = new Set<string>([focusId]);
  while (downQueue.length > 0) {
    const curId = downQueue.shift()!;
    const person = archive.people[curId];
    if (!person) continue;
    for (const unionId of person.unionIds) {
      const union = archive.unions[unionId];
      if (!union) continue;
      if (union.childIds.length > 0 || curId === focusId) {
        lineageUnions.add(union.id);
      }
      for (const childId of union.childIds) {
        if (archive.people[childId]) {
          descendants.add(childId);
          if (!downVisited.has(childId)) {
            downVisited.add(childId);
            downQueue.push(childId);
          }
        }
      }
    }
  }

  for (const spouse of getSpousesOf(archive, focusId)) {
    spouses.add(spouse.id);
  }
  for (const sibling of getSiblingsOf(archive, focusId)) {
    siblings.add(sibling.id);
  }

  return { ancestors, descendants, spouses, siblings, lineageUnions };
}

export interface ActiveBranchHighlightSets {
  activePersonIds: Set<string>;
  activeUnionIds: Set<string>;
}

/**
 * Computes the active prominence branch starting from `focusId`:
 * - Complete direct ancestral line above `focusId` (parents, grandparents, etc.) + parent unions
 * - Immediate circle: `focusId`'s spouse(s) and siblings (brothers/sisters) with their spouses & children
 * - Children and all subsequent descendants below `focusId` with their spouses/partners & downward unions
 * Strictly excludes parents/ancestors of spouses/in-laws and unrelated collateral branches so they soften calmly.
 */
export function computeActiveBranchSets(
  archive: FamilyArchive,
  focusId?: string,
): ActiveBranchHighlightSets {
  const activePersonIds = new Set<string>();
  const activeUnionIds = new Set<string>();

  if (!focusId || !archive.people[focusId]) {
    return { activePersonIds, activeUnionIds };
  }

  activePersonIds.add(focusId);

  // 1. Complete direct ancestral line above focusId ONLY (never traverses any spouse's parentUnionId)
  const upQueue: string[] = [focusId];
  const upVisited = new Set<string>([focusId]);
  while (upQueue.length > 0) {
    const curId = upQueue.shift()!;
    const person = archive.people[curId];
    if (!person?.parentUnionId) continue;
    const pUnion = archive.unions[person.parentUnionId];
    if (!pUnion) continue;
    activeUnionIds.add(pUnion.id);
    for (const parentId of pUnion.partnerIds) {
      if (archive.people[parentId]) {
        activePersonIds.add(parentId);
        if (!upVisited.has(parentId)) {
          upVisited.add(parentId);
          upQueue.push(parentId);
        }
      }
    }
  }

  // 2 & 3. Direct circle & downward lineages for focusId + siblings (brothers/sisters,
  // spouses, children, grandchildren, and downward unions — never traversing spouse ancestors).
  const siblings = getSiblingsOf(archive, focusId);
  const siblingIds = new Set(siblings.map((s) => s.id));
  const downQueue: string[] = [focusId, ...siblingIds];
  const downVisited = new Set<string>(downQueue);
  for (const sibId of siblingIds) {
    activePersonIds.add(sibId);
  }
  while (downQueue.length > 0) {
    const curId = downQueue.shift()!;
    const person = archive.people[curId];
    if (!person) continue;

    for (const unionId of person.unionIds) {
      const union = archive.unions[unionId];
      if (!union) continue;

      if (
        curId === focusId ||
        siblingIds.has(curId) ||
        union.childIds.length > 0 ||
        union.partnerIds.length > 1
      ) {
        activeUnionIds.add(union.id);
        for (const partnerId of union.partnerIds) {
          if (archive.people[partnerId]) {
            activePersonIds.add(partnerId);
          }
        }
      }

      for (const childId of union.childIds) {
        if (archive.people[childId]) {
          activePersonIds.add(childId);
          if (!downVisited.has(childId)) {
            downVisited.add(childId);
            downQueue.push(childId);
          }
        }
      }
    }
  }

  return { activePersonIds, activeUnionIds };
}

/**
 * Computes the compact, directly related chain for a focused person:
 * - The focused person
 * - All direct ancestors (parents, grandparents, etc.)
 * - Immediate siblings (without expanding siblings' descendants)
 * - Direct spouses and all direct descendants (children, grandchildren, and their spouses)
 *
 * Used for intelligent collapse so unrelated side branches do not bloat horizontal width.
 */
export function computeFocusedChainIds(
  archive: FamilyArchive,
  focusId?: string,
): Set<string> {
  const chainIds = new Set<string>();
  if (!focusId || !archive.people[focusId]) return chainIds;

  chainIds.add(focusId);

  // 1. Direct ancestors upward
  const upQueue: string[] = [focusId];
  const upVisited = new Set<string>([focusId]);
  while (upQueue.length > 0) {
    const curId = upQueue.shift()!;
    const person = archive.people[curId];
    if (!person?.parentUnionId) continue;
    const pUnion = archive.unions[person.parentUnionId];
    if (!pUnion) continue;
    for (const parentId of pUnion.partnerIds) {
      if (archive.people[parentId]) {
        chainIds.add(parentId);
        if (!upVisited.has(parentId)) {
          upVisited.add(parentId);
          upQueue.push(parentId);
        }
      }
    }
  }

  // 2. Immediate siblings only (no sibling descendants)
  for (const sib of getSiblingsOf(archive, focusId)) {
    chainIds.add(sib.id);
  }

  // 3. Spouses and direct descendants downward
  const downQueue: string[] = [focusId];
  const downVisited = new Set<string>([focusId]);
  while (downQueue.length > 0) {
    const curId = downQueue.shift()!;
    const person = archive.people[curId];
    if (!person) continue;

    for (const unionId of person.unionIds) {
      const union = archive.unions[unionId];
      if (!union) continue;
      for (const partnerId of union.partnerIds) {
        if (archive.people[partnerId]) {
          chainIds.add(partnerId);
        }
      }
      for (const childId of union.childIds) {
        if (archive.people[childId]) {
          chainIds.add(childId);
          if (!downVisited.has(childId)) {
            downVisited.add(childId);
            downQueue.push(childId);
          }
        }
      }
    }
  }

  return chainIds;
}

export function seedInitialRevealedIds(
  archive: FamilyArchive,
  focusId?: string,
): Set<string> {
  const targetId = focusId && archive.people[focusId] ? focusId : archive.rootPersonId;
  if (!targetId || !archive.people[targetId]) return new Set<string>();
  return expandNodeContext(archive, new Set<string>(), targetId);
}

export function expandNodeContext(
  archive: FamilyArchive,
  currentRevealed: Set<string>,
  personId: string,
): Set<string> {
  const next = new Set(currentRevealed);
  const person = archive.people[personId];
  if (!person) return next;

  next.add(personId);
  for (const spouse of getSpousesOf(archive, personId)) {
    next.add(spouse.id);
  }
  for (const parent of getParentsOf(archive, personId)) {
    next.add(parent.id);
  }
  for (const sibling of getSiblingsOf(archive, personId)) {
    next.add(sibling.id);
  }
  for (const child of getChildrenOf(archive, personId)) {
    next.add(child.id);
    for (const childSpouse of getSpousesOf(archive, child.id)) {
      next.add(childSpouse.id);
    }
  }
  return next;
}

export function expandAncestorsOf(
  archive: FamilyArchive,
  currentRevealed: Set<string>,
  personId: string,
  allGenerations = false,
): Set<string> {
  const next = new Set(currentRevealed);
  if (!archive.people[personId]) return next;

  const queue: Array<{ id: string; depth: number }> = [{ id: personId, depth: 0 }];
  const visited = new Set<string>([personId]);
  let stopAfterDepth: number | undefined;

  while (queue.length > 0) {
    const { id: curId, depth } = queue.shift()!;
    if (!allGenerations && stopAfterDepth !== undefined && depth > stopAfterDepth) {
      break;
    }
    const parents = getParentsOf(archive, curId);
    for (const parent of parents) {
      if (!next.has(parent.id)) {
        next.add(parent.id);
        if (!allGenerations && stopAfterDepth === undefined) {
          stopAfterDepth = depth;
        }
      }
      for (const parentSpouse of getSpousesOf(archive, parent.id)) {
        next.add(parentSpouse.id);
      }
      if (!visited.has(parent.id)) {
        visited.add(parent.id);
        queue.push({ id: parent.id, depth: depth + 1 });
      }
    }
  }
  return next;
}

export function expandDescendantsOf(
  archive: FamilyArchive,
  currentRevealed: Set<string>,
  personId: string,
  allGenerations = false,
): Set<string> {
  const next = new Set(currentRevealed);
  if (!archive.people[personId]) return next;

  const queue: Array<{ id: string; depth: number }> = [{ id: personId, depth: 0 }];
  const visited = new Set<string>([personId]);
  let stopAfterDepth: number | undefined;

  while (queue.length > 0) {
    const { id: curId, depth } = queue.shift()!;
    if (!allGenerations && stopAfterDepth !== undefined && depth > stopAfterDepth) {
      break;
    }
    for (const spouse of getSpousesOf(archive, curId)) {
      next.add(spouse.id);
    }
    const children = getChildrenOf(archive, curId);
    for (const child of children) {
      if (!next.has(child.id)) {
        next.add(child.id);
        if (!allGenerations && stopAfterDepth === undefined) {
          stopAfterDepth = depth;
        }
      }
      for (const childSpouse of getSpousesOf(archive, child.id)) {
        next.add(childSpouse.id);
      }
      if (!visited.has(child.id)) {
        visited.add(child.id);
        queue.push({ id: child.id, depth: depth + 1 });
      }
    }
  }
  return next;
}

export function collapseDescendantsOf(
  archive: FamilyArchive,
  currentRevealed: Set<string>,
  personId: string,
): Set<string> {
  const next = new Set(currentRevealed);
  const { descendants } = computeLineageSets(archive, personId);
  for (const descId of descendants) {
    next.delete(descId);
    for (const spouse of getSpousesOf(archive, descId)) {
      if (spouse.id !== personId) {
        const spouseKids = getChildrenOf(archive, spouse.id);
        const hasOtherVisibleLink = spouseKids.some((k) => !descendants.has(k.id) && next.has(k.id));
        if (!hasOtherVisibleLink) {
          next.delete(spouse.id);
        }
      }
    }
  }
  return next;
}

export function computeVisibleSubgraph(
  archive: FamilyArchive,
  viewMode: ViewMode,
  focusId: string | undefined,
  revealedIds: Set<string>,
): VisibleSubgraph {
  const visiblePersonIds = new Set<string>();
  const visibleUnionIds = new Set<string>();

  const allPeopleIds = Object.keys(archive.people);
  if (allPeopleIds.length === 0) {
    return {
      visiblePersonIds,
      visibleUnionIds,
      hiddenAncestorCounts: new Map(),
      hiddenDescendantCounts: new Map(),
    };
  }

  if (viewMode === 'complete') {
    for (const id of allPeopleIds) visiblePersonIds.add(id);
  } else if (viewMode === 'lineage') {
    const activeId =
      focusId && archive.people[focusId] ? focusId : archive.rootPersonId ?? allPeopleIds[0];
    const chainIds = computeFocusedChainIds(archive, activeId);
    for (const id of chainIds) visiblePersonIds.add(id);
  } else {
    for (const id of revealedIds) {
      if (archive.people[id]) visiblePersonIds.add(id);
    }
    if (focusId && archive.people[focusId]) {
      visiblePersonIds.add(focusId);
    }
    if (visiblePersonIds.size === 0) {
      const seed = seedInitialRevealedIds(archive, focusId ?? allPeopleIds[0]);
      for (const id of seed) visiblePersonIds.add(id);
    }
  }

  for (const union of Object.values(archive.unions)) {
    const visiblePartners = union.partnerIds.filter((id) => visiblePersonIds.has(id));
    const visibleChildren = union.childIds.filter((id) => visiblePersonIds.has(id));
    if (
      visiblePartners.length >= 2 ||
      (visiblePartners.length >= 1 && visibleChildren.length >= 1) ||
      (union.partnerIds.length === 0 && visibleChildren.length >= 2)
    ) {
      visibleUnionIds.add(union.id);
    }
  }

  const hiddenAncestorCounts = new Map<string, number>();
  const hiddenDescendantCounts = new Map<string, number>();

  for (const personId of visiblePersonIds) {
    const hasHiddenImmediateParent = getParentsOf(archive, personId).some(
      (p) => !visiblePersonIds.has(p.id),
    );
    const hasHiddenImmediateChild = getChildrenOf(archive, personId).some(
      (c) => !visiblePersonIds.has(c.id),
    );

    if (hasHiddenImmediateParent || hasHiddenImmediateChild) {
      const sets = computeLineageSets(archive, personId);
      if (hasHiddenImmediateParent) {
        let hiddenAnc = 0;
        for (const ancId of sets.ancestors) {
          if (!visiblePersonIds.has(ancId)) hiddenAnc += 1;
        }
        if (hiddenAnc > 0) hiddenAncestorCounts.set(personId, hiddenAnc);
      }
      if (hasHiddenImmediateChild) {
        let hiddenDesc = 0;
        for (const descId of sets.descendants) {
          if (!visiblePersonIds.has(descId)) hiddenDesc += 1;
        }
        if (hiddenDesc > 0) hiddenDescendantCounts.set(personId, hiddenDesc);
      }
    }
  }

  return {
    visiblePersonIds,
    visibleUnionIds,
    hiddenAncestorCounts,
    hiddenDescendantCounts,
  };
}

export function computeKinshipLabel(
  archive: FamilyArchive,
  fromId: string,
  toId: string,
  lang: LanguageCode = 'en',
): string {
  if (fromId === toId) {
    return lang === 'ta' ? 'தேர்ந்தெடுக்கப்பட்ட நபர்' : 'Selected Individual';
  }
  const from = archive.people[fromId];
  const to = archive.people[toId];
  if (!from || !to) return lang === 'ta' ? 'உறவினர்' : 'Relative';

  if (getSpousesOf(archive, fromId).some((s) => s.id === toId)) {
    return lang === 'ta' ? 'வாழ்க்கைத் துணைவர்' : 'Spouse / Partner';
  }

  if (getParentsOf(archive, fromId).some((p) => p.id === toId)) {
    if (lang === 'ta') {
      return to.gender === 'female' ? 'தாய்' : to.gender === 'male' ? 'தந்தை' : 'பெற்றோர்';
    }
    return to.gender === 'female' ? 'Mother' : to.gender === 'male' ? 'Father' : 'Parent';
  }
  if (getChildrenOf(archive, fromId).some((c) => c.id === toId)) {
    if (lang === 'ta') {
      return to.gender === 'female' ? 'மகள்' : to.gender === 'male' ? 'மகன்' : 'பிள்ளை';
    }
    return to.gender === 'female' ? 'Daughter' : to.gender === 'male' ? 'Son' : 'Child';
  }
  if (getSiblingsOf(archive, fromId).some((s) => s.id === toId)) {
    return lang === 'ta' ? 'உடன்பிறப்பு' : 'Sibling';
  }

  const ancDepth = shortestStepDistance(archive, fromId, toId, 'up');
  if (ancDepth !== undefined) {
    if (ancDepth === 2) {
      if (lang === 'ta') {
        return to.gender === 'female' ? 'பாட்டி' : to.gender === 'male' ? 'தாத்தா' : 'பாட்டனார்';
      }
      return to.gender === 'female' ? 'Grandmother' : to.gender === 'male' ? 'Grandfather' : 'Grandparent';
    }
    if (ancDepth >= 3) {
      if (lang === 'ta') {
        if (ancDepth === 3) {
          return to.gender === 'female' ? 'கொள்ளுப் பாட்டி' : 'கொள்ளுத் தாத்தா';
        }
        return to.gender === 'female' ? 'முப்பாட்டி' : 'முப்பாட்டன்';
      }
      const greats = 'Great-'.repeat(ancDepth - 2);
      const base = to.gender === 'female' ? 'Grandmother' : to.gender === 'male' ? 'Grandfather' : 'Grandparent';
      return `${greats}${base}`;
    }
  }

  const descDepth = shortestStepDistance(archive, fromId, toId, 'down');
  if (descDepth !== undefined) {
    if (descDepth === 2) {
      if (lang === 'ta') {
        return to.gender === 'female' ? 'பேத்தி' : to.gender === 'male' ? 'பேரன்' : 'பேரக்குழந்தை';
      }
      return to.gender === 'female' ? 'Granddaughter' : to.gender === 'male' ? 'Grandson' : 'Grandchild';
    }
    if (descDepth >= 3) {
      if (lang === 'ta') {
        const greats = 'கொள்ளு '.repeat(descDepth - 2).trim();
        return to.gender === 'female' ? `${greats} பேத்தி` : `${greats} பேரன்`;
      }
      const greats = 'Great-'.repeat(descDepth - 2);
      const base = to.gender === 'female' ? 'Granddaughter' : to.gender === 'male' ? 'Grandson' : 'Grandchild';
      return `${greats}${base}`;
    }
  }

  const upMapFrom = ancestorDepthMap(archive, fromId);
  const upMapTo = ancestorDepthMap(archive, toId);
  let bestSum = Infinity;
  let bestD1 = 0;
  let bestD2 = 0;
  for (const [ancId, d1] of upMapFrom.entries()) {
    const d2 = upMapTo.get(ancId);
    if (d2 !== undefined && d1 + d2 < bestSum) {
      bestSum = d1 + d2;
      bestD1 = d1;
      bestD2 = d2;
    }
  }

  if (bestSum < Infinity) {
    if (bestD1 === 2 && bestD2 === 1) {
      if (lang === 'ta') {
        return to.gender === 'female' ? 'அத்தை / சித்தி' : to.gender === 'male' ? 'மாமா / சித்தப்பா' : 'பெரியவர்';
      }
      return to.gender === 'female' ? 'Aunt' : to.gender === 'male' ? 'Uncle' : 'Aunt / Uncle';
    }
    if (bestD1 === 1 && bestD2 === 2) {
      if (lang === 'ta') {
        return to.gender === 'female' ? 'மருமகள் / சகோதரர் மகள்' : 'மருமகன் / சகோதரர் மகன்';
      }
      return to.gender === 'female' ? 'Niece' : to.gender === 'male' ? 'Nephew' : 'Niece / Nephew';
    }
    if (bestD1 >= 2 && bestD2 >= 2) {
      if (lang === 'ta') return 'உறவினர் (மாமன் / சகோதர வழி)';
      const degree = Math.min(bestD1, bestD2) - 1;
      const removed = Math.abs(bestD1 - bestD2);
      const ord = degree === 1 ? '1st' : degree === 2 ? '2nd' : degree === 3 ? '3rd' : `${degree}th`;
      return removed === 0 ? `${ord} Cousin` : `${ord} Cousin (${removed}x removed)`;
    }
  }

  return lang === 'ta' ? 'விரிவான குடும்ப உறவு' : 'Extended Family';
}

function shortestStepDistance(
  archive: FamilyArchive,
  startId: string,
  targetId: string,
  direction: 'up' | 'down',
): number | undefined {
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  const visited = new Set<string>([startId]);

  while (queue.length > 0) {
    const { id, depth } = queue.shift()!;
    const neighbors =
      direction === 'up' ? getParentsOf(archive, id) : getChildrenOf(archive, id);
    for (const neighbor of neighbors) {
      if (neighbor.id === targetId) return depth + 1;
      if (!visited.has(neighbor.id)) {
        visited.add(neighbor.id);
        queue.push({ id: neighbor.id, depth: depth + 1 });
      }
    }
  }
  return undefined;
}

function ancestorDepthMap(archive: FamilyArchive, startId: string): Map<string, number> {
  const map = new Map<string, number>([[startId, 0]]);
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  while (queue.length > 0) {
    const { id, depth } = queue.shift()!;
    for (const parent of getParentsOf(archive, id)) {
      if (!map.has(parent.id)) {
        map.set(parent.id, depth + 1);
        queue.push({ id: parent.id, depth: depth + 1 });
      }
    }
  }
  return map;
}

export interface ThreeGenSearchMatch {
  person: Person;
  directFather?: Person;
  matchedFatherAncestor?: Person;
  /** 1 = Direct Father, 2 = Grandfather, 3 = Great-Grandfather */
  matchedGenerationDepth?: 1 | 2 | 3;
  score: number;
}

function collectAllPersonNames(person: Person): string[] {
  return [
    person.name,
    person.translations?.name?.en,
    person.translations?.name?.ta,
  ]
    .filter((v): v is string => Boolean(v?.trim()))
    .map((v) => v.trim().toLowerCase());
}

export function getDirectFatherOf(
  archive: FamilyArchive,
  personId: string,
): Person | undefined {
  const parents = getParentsOf(archive, personId);
  if (parents.length === 0) return undefined;
  return (
    parents.find((p) => p.gender === 'male') ??
    parents.find((p) => p.gender !== 'female') ??
    undefined
  );
}

function findPaternalAncestorMatchWithinDepth(
  archive: FamilyArchive,
  personId: string,
  fatherQueryLower: string,
  maxGenerations = 3,
): { ancestor: Person; depth: 1 | 2 | 3; directPatrilineal: boolean } | undefined {
  interface QueueNode {
    id: string;
    depth: number;
    directPatrilineal: boolean;
  }
  const startParents = getParentsOf(archive, personId);
  if (startParents.length === 0) return undefined;

  const directFather = getDirectFatherOf(archive, personId);
  const queue: QueueNode[] = [];
  const visited = new Set<string>([personId]);

  for (const parent of startParents) {
    if (parent.gender === 'male' || (directFather?.id === parent.id && parent.gender !== 'female')) {
      queue.push({ id: parent.id, depth: 1, directPatrilineal: true });
    } else if (parent.gender === 'female') {
      // Traverse through mother too for grandfather/great-grandfather at depth 2..3 (marked non-patrilineal)
      queue.push({ id: parent.id, depth: 1, directPatrilineal: false });
    }
    visited.add(parent.id);
  }

  let bestMatch: { ancestor: Person; depth: 1 | 2 | 3; directPatrilineal: boolean } | undefined;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const person = archive.people[cur.id];
    if (!person) continue;

    // A "father's name" match applies to paternal male (or unspecified non-female) ancestors in depth 1..3
    const eligibleAsFather =
      person.gender === 'male' ||
      (cur.depth === 1 && directFather?.id === person.id && person.gender !== 'female');

    if (eligibleAsFather && cur.depth >= 1 && cur.depth <= maxGenerations) {
      const names = collectAllPersonNames(person);
      if (names.some((n) => n.includes(fatherQueryLower))) {
        const candidate = {
          ancestor: person,
          depth: cur.depth as 1 | 2 | 3,
          directPatrilineal: cur.directPatrilineal,
        };
        if (
          !bestMatch ||
          candidate.depth < bestMatch.depth ||
          (candidate.depth === bestMatch.depth &&
            candidate.directPatrilineal &&
            !bestMatch.directPatrilineal)
        ) {
          bestMatch = candidate;
        }
      }
    }

    if (cur.depth < maxGenerations) {
      const nextFather = getDirectFatherOf(archive, person.id);
      for (const nextParent of getParentsOf(archive, person.id)) {
        if (!visited.has(nextParent.id)) {
          visited.add(nextParent.id);
          const isNextPatrilineal =
            cur.directPatrilineal && nextFather?.id === nextParent.id;
          if (nextParent.gender !== 'female' || cur.depth + 1 < maxGenerations) {
            queue.push({
              id: nextParent.id,
              depth: cur.depth + 1,
              directPatrilineal: isNextPatrilineal,
            });
          }
        }
      }
    }
  }

  return bestMatch;
}

/**
 * Searches profiles within up to three generations combining Individual's Name & Father's Name
 * (supporting both English and Tamil scripts).
 */
export function searchProfilesByIndividualAndFather(
  archive: FamilyArchive,
  individualQuery: string,
  fatherQuery: string,
  maxGenerations = 3,
): ThreeGenSearchMatch[] {
  const indQ = individualQuery.trim().toLowerCase();
  const patQ = fatherQuery.trim().toLowerCase();
  const matches: ThreeGenSearchMatch[] = [];

  for (const person of Object.values(archive.people)) {
    const directFather = getDirectFatherOf(archive, person.id);

    if (patQ) {
      const nameList = collectAllPersonNames(person);
      if (indQ && !nameList.some((n) => n.includes(indQ))) {
        continue;
      }
      const fatherMatch = findPaternalAncestorMatchWithinDepth(
        archive,
        person.id,
        patQ,
        maxGenerations,
      );
      if (!fatherMatch) continue;

      const baseDepthScore =
        fatherMatch.depth === 1 ? 100 : fatherMatch.depth === 2 ? 78 : 58;
      const lineBonus = fatherMatch.directPatrilineal ? 6 : 0;
      const exactBonus = indQ && nameList.some((n) => n === indQ) ? 10 : 0;
      matches.push({
        person,
        directFather,
        matchedFatherAncestor: fatherMatch.ancestor,
        matchedGenerationDepth: fatherMatch.depth,
        score: baseDepthScore + lineBonus + exactBonus,
      });
    } else if (indQ) {
      const haystack = [
        ...collectAllPersonNames(person),
        person.translations?.birthPlace?.en,
        person.translations?.birthPlace?.ta,
        person.birthPlace,
        person.translations?.occupation?.en,
        person.translations?.occupation?.ta,
        person.occupation,
        person.birthYear ? String(person.birthYear) : undefined,
      ]
        .filter((v): v is string => Boolean(v))
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(indQ)) continue;

      const exactName = collectAllPersonNames(person).some((n) => n === indQ);
      const namePrefix = collectAllPersonNames(person).some((n) => n.startsWith(indQ));
      matches.push({
        person,
        directFather,
        score: exactName ? 100 : namePrefix ? 85 : 65,
      });
    } else {
      matches.push({
        person,
        directFather,
        score: 50,
      });
    }
  }

  return matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.person.birthYear ?? 9999) - (b.person.birthYear ?? 9999);
  });
}

/**
 * Returns every profile ID whose Admin-designated Family Representative mobile matches mobileE164.
 */
export function getRepresentativeRootIds(archive: FamilyArchive, mobileE164?: string): string[] {
  if (!mobileE164) return [];
  return Object.values(archive.people)
    .filter((p) => p.representativeMobile === mobileE164)
    .map((p) => p.id);
}

/**
 * Computes the complete member ID set belonging to an external/collateral Family Representative's branch:
 * includes the designated anchor profile(s), their natal ancestors & natal siblings, their descendants,
 * and spouses/relatives within that external branch — without leaking upward into the primary root lineage.
 */
export function computeRepresentativeBranchScope(
  archive: FamilyArchive,
  anchorIds: string[],
): Set<string> {
  const scope = new Set<string>();
  if (anchorIds.length === 0) return scope;

  // Identify primary-community lineage IDs (rootPersonId's own bloodline excluding external-family anchors)
  const anchorSet = new Set(anchorIds);
  const primaryBloodline = new Set<string>();
  if (archive.rootPersonId && !anchorSet.has(archive.rootPersonId)) {
    const pQueue = [archive.rootPersonId];
    while (pQueue.length > 0) {
      const pid = pQueue.shift()!;
      if (primaryBloodline.has(pid) || anchorSet.has(pid)) continue;
      const p = archive.people[pid];
      if (!p || p.isExternalFamily) continue;
      primaryBloodline.add(pid);
      if (p.parentUnionId) {
        const pu = archive.unions[p.parentUnionId];
        if (pu) {
          for (const par of pu.partnerIds) pQueue.push(par);
          for (const ch of pu.childIds) pQueue.push(ch);
        }
      }
      for (const uid of p.unionIds) {
        const u = archive.unions[uid];
        if (u) {
          for (const ch of u.childIds) pQueue.push(ch);
        }
      }
    }
  }

  interface QueueNode {
    id: string;
    traverseUp: boolean;
  }
  const visitedUp = new Set<string>();
  const queue: QueueNode[] = anchorIds.map((id) => ({ id, traverseUp: true }));

  while (queue.length > 0) {
    const { id, traverseUp } = queue.shift()!;
    const person = archive.people[id];
    if (!person) continue;

    const alreadyVisited = scope.has(id);
    if (alreadyVisited && (!traverseUp || visitedUp.has(id))) continue;

    scope.add(id);
    if (traverseUp) visitedUp.add(id);

    // Traverse upward through natal parental union (parents & siblings of this branch)
    if (traverseUp && person.parentUnionId) {
      const pUnion = archive.unions[person.parentUnionId];
      if (pUnion) {
        for (const parentId of pUnion.partnerIds) {
          if (!primaryBloodline.has(parentId) || anchorSet.has(parentId)) {
            queue.push({ id: parentId, traverseUp: true });
          }
        }
        for (const sibId of pUnion.childIds) {
          if (!primaryBloodline.has(sibId) || anchorSet.has(sibId)) {
            queue.push({ id: sibId, traverseUp: false });
          }
        }
      }
    }

    // Traverse downward through own unions to children, grandchildren, and non-primary spouses
    for (const uid of person.unionIds) {
      const union = archive.unions[uid];
      if (!union) continue;
      for (const childId of union.childIds) {
        queue.push({ id: childId, traverseUp: false });
      }
      for (const partnerId of union.partnerIds) {
        if (partnerId === id) continue;
        // Include external spouse inside branch if not a core primary-community member
        if (!primaryBloodline.has(partnerId) || anchorSet.has(partnerId)) {
          queue.push({ id: partnerId, traverseUp: false });
        }
      }
    }
  }

  return scope;
}

export function getOppositeBinaryGender(gender: GenderCode): GenderCode | null {
  if (gender === 'male') return 'female';
  if (gender === 'female') return 'male';
  return null;
}

/**
 * Enforces complementary husband/wife binary gender pairing:
 * when a person's gender is set to 'male' or 'female', all linked spouses
 * are automatically updated to the opposite gender ('female' or 'male').
 */
export function syncSpousesGender(
  archive: FamilyArchive,
  personId: string,
  gender: GenderCode,
  actorMobile = 'system',
): FamilyArchive {
  const opposite = getOppositeBinaryGender(gender);
  if (!opposite || !archive.people[personId]) return archive;

  let next = archive;
  for (const spouse of getSpousesOf(archive, personId)) {
    if (spouse.gender !== opposite) {
      next = updatePersonProfile(
        next,
        spouse.id,
        {
          name: spouse.name,
          gender: opposite,
          birthYear: spouse.birthYear,
          birthDate: spouse.birthDate,
          birthPlace: spouse.birthPlace,
          isLiving: spouse.isLiving,
          deathYear: spouse.deathYear,
          deathDate: spouse.deathDate,
          restingPlace: spouse.restingPlace,
          occupation: spouse.occupation,
          epitaph: spouse.epitaph,
          biography: spouse.biography,
          translations: spouse.translations,
          photo: spouse.photo,
        },
        actorMobile,
      );
    }
  }
  return next;
}
