import {
  dispatchNotificationEvent,
  getLifecycleHooks,
  getSyncTransport,
} from '../core/updateHooks';
import {
  deleteSubmissionRecord,
  listSubmissionsForArchive,
  saveArchive,
  saveSubmissionRecord,
} from '../storage/archiveDb';
import type { FamilyArchive, PendingSubmission } from '../types/lineage';

const CHANNEL_NAME = 'atelier-lineage-hybrid-sync-v2';

type HybridSyncEvent =
  | { type: 'archive-published'; archiveId: string; updatedAt: number }
  | { type: 'submissions-updated'; archiveId: string };

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

function broadcast(evt: HybridSyncEvent): void {
  try {
    getChannel()?.postMessage(evt);
  } catch {
    // Ignore broadcast errors
  }
}

export function subscribeHybridSync(
  handler: (evt: HybridSyncEvent) => void,
): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const listener = (message: MessageEvent<HybridSyncEvent>) => {
    if (message.data) handler(message.data);
  };
  ch.addEventListener('message', listener);
  return () => ch.removeEventListener('message', listener);
}

export async function commitApprovedArchiveHybrid(
  archive: FamilyArchive,
): Promise<void> {
  await saveArchive(archive);
  const transport = getSyncTransport();
  if (transport) {
    await transport.publishApprovedArchive(archive);
  }
  getLifecycleHooks().onAfterArchiveCommit?.(archive);
  broadcast({
    type: 'archive-published',
    archiveId: archive.id,
    updatedAt: archive.updatedAt,
  });
}

export async function enqueuePendingSubmissionHybrid(
  submission: PendingSubmission,
): Promise<PendingSubmission> {
  const hook = getLifecycleHooks().onBeforeSubmission;
  const processed = hook ? hook(submission) : submission;

  await saveSubmissionRecord(processed);
  const transport = getSyncTransport();
  if (transport) {
    await transport.submitPendingChange(processed);
  }
  await dispatchNotificationEvent({
    kind: 'submission-queued',
    title: 'New Family Submission Pending',
    body: `${processed.submittedByName}: ${processed.summary}`,
    metadata: {
      submissionId: processed.id,
      submittedByMobile: processed.submittedByMobile,
    },
  });
  broadcast({
    type: 'submissions-updated',
    archiveId: processed.archiveId,
  });
  return processed;
}

export async function fetchPendingQueueHybrid(
  archiveId: string,
): Promise<PendingSubmission[]> {
  const transport = getSyncTransport();
  if (transport) {
    const remote = await transport.fetchPendingSubmissions(archiveId);
    for (const item of remote) {
      await saveSubmissionRecord(item);
    }
  }
  return listSubmissionsForArchive(archiveId);
}

export async function resolvePendingSubmissionHybrid(
  submission: PendingSubmission,
): Promise<void> {
  await saveSubmissionRecord(submission);
  const transport = getSyncTransport();
  if (transport) {
    await transport.resolvePendingSubmission(submission);
  }
  await dispatchNotificationEvent({
    kind: submission.status === 'approved' ? 'submission-approved' : 'submission-rejected',
    recipientMobile: submission.submittedByMobile,
    title:
      submission.status === 'approved'
        ? 'Lineage Submission Confirmed'
        : 'Lineage Submission Declined',
    body: submission.summary,
    metadata: { submissionId: submission.id },
  });
  broadcast({
    type: 'submissions-updated',
    archiveId: submission.archiveId,
  });
}

export async function withdrawPendingSubmissionHybrid(
  submissionId: string,
  archiveId: string,
): Promise<void> {
  await deleteSubmissionRecord(submissionId);
  broadcast({
    type: 'submissions-updated',
    archiveId,
  });
}
