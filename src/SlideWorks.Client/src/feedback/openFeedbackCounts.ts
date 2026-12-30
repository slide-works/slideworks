import type { FeedbackSlideThreads } from './useFeedback';

// A slide's open threads, and how many of those still need the author's approval (D4).
export type OpenFeedback = { open: number; waiting: number };

// D12: the author's slide list shows a small count of each slide's open (not resolved, not rejected) top-level
// feedback threads, so they can see which slides still need attention without opening each one. null (feedback not
// yet read, or the read failed) is the same as no open feedback: an empty map. A slide with zero open threads is left
// out, so the badge that reads this map can simply draw nothing for it.
export function openFeedbackCounts(
  slides: FeedbackSlideThreads[] | null,
): ReadonlyMap<number, OpenFeedback> {
  const counts = new Map<number, OpenFeedback>();
  for (const { slide, threads } of slides ?? []) {
    const open = threads.filter(
      (thread) => !thread.resolved && thread.approvalStatus !== 'rejected',
    );
    const waiting = open.filter((thread) => thread.approvalStatus === 'pending').length;
    if (open.length > 0) counts.set(slide, { open: open.length, waiting });
  }
  return counts;
}
