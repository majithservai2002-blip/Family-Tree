import type {
  FamilyArchive,
  PendingSubmission,
  Person,
  PrivatePhoneRecord,
  SubmissionAction,
  SubmissionPayload,
  Union,
  UserRole,
  UserSession,
} from '../types/lineage';
import {
  addChild,
  addParents,
  addRootPerson,
  addSibling,
  addSpouse,
  computeRepresentativeBranchScope,
  deleteGuardedPerson,
  generateId,
  getRepresentativeRootIds,
  linkExistingChild,
  linkExistingParent,
  linkExistingSibling,
  linkExistingSpouse,
  updatePersonProfile,
  updateUnionDetails,
} from './lineageGraph';

export function isAdminSession(session: UserSession | null): boolean {
  return session?.role === 'admin';
}

export function resolveEffectiveUserRole(
  session: UserSession | null,
  archive?: FamilyArchive | null,
): UserRole {
  if (!session) return 'member';
  if (session.role === 'admin') return 'admin';
  if (archive && getRepresentativeRootIds(archive, session.mobileE164).length > 0) {
    return 'representative';
  }
  return session.role === 'representative' ? 'representative' : 'member';
}

export function isRepresentativeSession(
  session: UserSession | null,
  archive?: FamilyArchive | null,
): boolean {
  return resolveEffectiveUserRole(session, archive) === 'representative';
}

export function getRepresentativeScopedIds(
  session: UserSession | null,
  archive?: FamilyArchive | null,
): Set<string> {
  if (!session || !archive || isAdminSession(session)) return new Set();
  const rootIds = getRepresentativeRootIds(archive, session.mobileE164);
  if (rootIds.length === 0) return new Set();
  return computeRepresentativeBranchScope(archive, rootIds);
}

export function canDesignateRepresentative(session: UserSession | null): boolean {
  return isAdminSession(session);
}

export function canSubmitChanges(session: UserSession | null): boolean {
  return session !== null && Boolean(session.mobileE164);
}

/**
 * Only the Administrator can edit any confirmed profile;
 * family members can only edit entries they personally submitted.
 */
export function canEditPerson(session: UserSession | null, person: Person): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  return person.createdByMobile === session.mobileE164;
}

/**
 * Deletion of confirmed lineage entries is strictly restricted to the Administrator,
 * except family members may delete/request deletion of entries they personally submitted.
 */
export function canDeletePerson(session: UserSession | null, person: Person): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  if (session.role === 'representative') return false;
  return person.createdByMobile === session.mobileE164;
}

export function canImmediateDeleteConfirmed(session: UserSession | null): boolean {
  return session?.role === 'admin';
}

export function canApproveSubmissions(session: UserSession | null): boolean {
  return session?.role === 'admin';
}

/**
 * Checks whether the active session has Admin-level global approval OR scoped
 * Family Representative approval for a non-deletion submission inside their designated branch.
 * Persistent deletions are strictly prohibited for Representatives.
 */
export function canApproveSubmissionForArchive(
  session: UserSession | null,
  archive: FamilyArchive | null | undefined,
  submission: PendingSubmission,
): boolean {
  if (!session || !archive || submission.status !== 'pending') return false;
  if (session.role === 'admin') return true;

  // Representatives have ZERO deletion or root-creation privileges
  if (submission.action === 'delete-person' || submission.action === 'create-root') {
    return false;
  }

  const scope = getRepresentativeScopedIds(session, archive);
  if (scope.size === 0) return false;

  if (submission.action === 'update-union') {
    const union = submission.payload.targetUnionId
      ? archive.unions[submission.payload.targetUnionId]
      : undefined;
    return Boolean(union && union.partnerIds.some((pid) => scope.has(pid)));
  }

  return Boolean(submission.payload.targetPersonId && scope.has(submission.payload.targetPersonId));
}

export function canManageArchiveSettings(session: UserSession | null): boolean {
  return session?.role === 'admin';
}

export function canEditUnion(session: UserSession | null, union?: Union): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  return Boolean(union && union.createdByMobile === session.mobileE164);
}

export function canDeleteUnion(session: UserSession | null, union?: Union): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  if (session.role === 'representative') return false;
  return Boolean(union && union.createdByMobile === session.mobileE164);
}

export function canWithdrawPendingSubmission(
  session: UserSession | null,
  submission: PendingSubmission,
): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  return (
    submission.status === 'pending' &&
    submission.submittedByMobile === session.mobileE164
  );
}

/**
 * Private phone number access is strictly isolated to the Administrator,
 * the entry's original creator, or the matching phone owner themselves.
 */
export function canAccessPrivatePhone(
  session: UserSession | null,
  person: Person | undefined,
  record?: PrivatePhoneRecord,
): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  if (person && person.createdByMobile === session.mobileE164) return true;
  if (record && (record.ownerMobile === session.mobileE164 || record.phoneE164 === session.mobileE164)) {
    return true;
  }
  return false;
}

/**
 * Grants authenticated users scoped visibility strictly to their own personal entries & submissions.
 */
export function getPersonalOwnedPersonIds(
  archive: FamilyArchive,
  session: UserSession | null,
): string[] {
  if (!session) return [];
  return Object.values(archive.people)
    .filter((p) => p.createdByMobile === session.mobileE164)
    .map((p) => p.id);
}

function stripUnauthorizedRepresentativeDraft(
  draft: SubmissionPayload['primaryDraft'],
): SubmissionPayload['primaryDraft'] {
  if (!draft) return draft;
  return {
    ...draft,
    isExternalFamily: undefined,
    representativeMobile: undefined,
    representativeName: undefined,
  };
}

export function createPendingSubmission(params: {
  archive: FamilyArchive;
  session: UserSession;
  action: SubmissionAction;
  summary: string;
  payload: SubmissionPayload;
}): PendingSubmission {
  const { archive, session, action, summary, payload } = params;
  if (!canSubmitChanges(session)) {
    throw new Error('Mobile authentication is required to submit lineage updates.');
  }

  // Enforce strict ownership guard: regular members may only modify or remove their own submitted entries
  if (
    (action === 'update-person' || action === 'delete-person' || action === 'upload-photo') &&
    payload.targetPersonId
  ) {
    const existing = archive.people[payload.targetPersonId];
    if (existing && !canEditPerson(session, existing)) {
      throw new Error(
        'Access denied: you can only modify or remove entries you personally submitted.',
      );
    }
  }
  if (action === 'update-union' && payload.targetUnionId) {
    const union = archive.unions[payload.targetUnionId];
    if (!canEditUnion(session, union)) {
      throw new Error(
        'Access denied: only the Administrator or original union author may modify this union.',
      );
    }
  }

  // Non-admins cannot designate or elevate Family Representative status via pending submissions
  const safePayload: SubmissionPayload = canDesignateRepresentative(session)
    ? payload
    : {
        ...payload,
        primaryDraft: stripUnauthorizedRepresentativeDraft(payload.primaryDraft),
        secondParentDraft: stripUnauthorizedRepresentativeDraft(payload.secondParentDraft),
      };

  return {
    id: generateId('sub'),
    archiveId: archive.id,
    action,
    status: 'pending',
    submittedByMobile: session.mobileE164,
    submittedByName: session.displayName,
    submittedAt: Date.now(),
    summary,
    payload: safePayload,
  };
}

/**
 * Applies an Administrator-confirmed (or scoped Family Representative-confirmed non-deletion)
 * submission to the FamilyArchive, preserving the original submitting member's attribution.
 */
export function applySubmissionToArchive(
  archive: FamilyArchive,
  submission: PendingSubmission,
  reviewerSession: UserSession,
): { archive: FamilyArchive; focusPersonId?: string } {
  if (submission.action === 'delete-person' && !isAdminSession(reviewerSession)) {
    throw new Error(
      'Access denied: only the Primary Administrator inside Administrator Settings may confirm record deletions.',
    );
  }
  if (!canApproveSubmissionForArchive(reviewerSession, archive, submission)) {
    throw new Error(
      'Only the Administrator or designated Branch Representative for this branch may confirm and publish submissions.',
    );
  }

  const authorMobile = submission.submittedByMobile;
  const { action } = submission;
  const payload: SubmissionPayload = isAdminSession(reviewerSession)
    ? submission.payload
    : {
        ...submission.payload,
        primaryDraft: stripUnauthorizedRepresentativeDraft(submission.payload.primaryDraft),
        secondParentDraft: stripUnauthorizedRepresentativeDraft(
          submission.payload.secondParentDraft,
        ),
      };

  switch (action) {
    case 'create-root': {
      if (!payload.primaryDraft) throw new Error('Missing profile data.');
      const res = addRootPerson(archive, payload.primaryDraft, authorMobile);
      return { archive: res.archive, focusPersonId: res.personId };
    }
    case 'update-person': {
      if (!payload.targetPersonId || !payload.primaryDraft) {
        throw new Error('Missing target profile for update.');
      }
      const next = updatePersonProfile(
        archive,
        payload.targetPersonId,
        payload.primaryDraft,
        authorMobile,
      );
      return { archive: next, focusPersonId: payload.targetPersonId };
    }
    case 'upload-photo': {
      if (!payload.targetPersonId || !payload.photo) {
        throw new Error('Missing target person or photo payload.');
      }
      const existing = archive.people[payload.targetPersonId];
      if (!existing) throw new Error('Target individual no longer exists.');
      const next = updatePersonProfile(
        archive,
        payload.targetPersonId,
        {
          name: existing.name,
          gender: existing.gender,
          birthYear: existing.birthYear,
          birthDate: existing.birthDate,
          birthPlace: existing.birthPlace,
          isLiving: existing.isLiving,
          deathYear: existing.deathYear,
          deathDate: existing.deathDate,
          restingPlace: existing.restingPlace,
          occupation: existing.occupation,
          epitaph: existing.epitaph,
          biography: existing.biography,
          photo: payload.photo,
        },
        authorMobile,
      );
      return { archive: next, focusPersonId: payload.targetPersonId };
    }
    case 'delete-person': {
      if (!payload.targetPersonId) throw new Error('Missing target person ID.');
      const res = deleteGuardedPerson(archive, payload.targetPersonId, {
        allowConnectedOverride: true,
        deletedByMobile: reviewerSession.mobileE164,
      });
      return { archive: res.archive, focusPersonId: res.nextFocusId };
    }
    case 'add-spouse': {
      if (!payload.targetPersonId || !payload.primaryDraft) {
        throw new Error('Missing spouse data.');
      }
      const res = addSpouse(
        archive,
        payload.targetPersonId,
        payload.primaryDraft,
        payload.unionDraft,
        payload.attachToUnionId,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: res.personId };
    }
    case 'link-spouse': {
      if (!payload.targetPersonId || !payload.existingPersonId) {
        throw new Error('Missing spouse link IDs.');
      }
      const res = linkExistingSpouse(
        archive,
        payload.targetPersonId,
        payload.existingPersonId,
        payload.unionDraft,
        payload.attachToUnionId,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: payload.existingPersonId };
    }
    case 'add-child': {
      if (!payload.targetPersonId || !payload.primaryDraft) {
        throw new Error('Missing child profile data.');
      }
      const res = addChild(
        archive,
        payload.targetPersonId,
        payload.primaryDraft,
        payload.attachToUnionId,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: res.personId };
    }
    case 'link-child': {
      if (!payload.targetPersonId || !payload.existingPersonId) {
        throw new Error('Missing child link IDs.');
      }
      const res = linkExistingChild(
        archive,
        payload.targetPersonId,
        payload.existingPersonId,
        payload.attachToUnionId,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: payload.existingPersonId };
    }
    case 'add-parents': {
      if (!payload.targetPersonId || !payload.primaryDraft) {
        throw new Error('Missing parent profile data.');
      }
      const res = addParents(
        archive,
        payload.targetPersonId,
        payload.primaryDraft,
        payload.secondParentDraft,
        payload.unionDraft,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: res.parentIds[0] };
    }
    case 'link-parent': {
      if (!payload.targetPersonId || !payload.existingPersonId) {
        throw new Error('Missing parent link IDs.');
      }
      const res = linkExistingParent(
        archive,
        payload.targetPersonId,
        payload.existingPersonId,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: payload.existingPersonId };
    }
    case 'add-sibling': {
      if (!payload.targetPersonId || !payload.primaryDraft) {
        throw new Error('Missing sibling profile data.');
      }
      const res = addSibling(
        archive,
        payload.targetPersonId,
        payload.primaryDraft,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: res.personId };
    }
    case 'link-sibling': {
      if (!payload.targetPersonId || !payload.existingPersonId) {
        throw new Error('Missing sibling link IDs.');
      }
      const res = linkExistingSibling(
        archive,
        payload.targetPersonId,
        payload.existingPersonId,
        authorMobile,
      );
      return { archive: res.archive, focusPersonId: payload.existingPersonId };
    }
    case 'update-union': {
      if (!payload.targetUnionId || !payload.unionDraft) {
        throw new Error('Missing union details.');
      }
      const next = updateUnionDetails(archive, payload.targetUnionId, payload.unionDraft);
      return { archive: next };
    }
  }
}
