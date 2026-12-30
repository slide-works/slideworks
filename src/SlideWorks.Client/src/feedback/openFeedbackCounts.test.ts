import { describe, expect, it } from 'vitest';
import type { FeedbackThread } from './useFeedback';
import { openFeedbackCounts } from './openFeedbackCounts';

function thread(overrides: Partial<FeedbackThread> = {}): FeedbackThread {
  return {
    id: 'fb-1',
    authorName: 'Riley',
    byAgent: false,
    isMe: false,
    body: 'Hard to read',
    approvalStatus: 'approved',
    rejectionReason: null,
    resolved: false,
    atLabel: 'just now',
    replies: [],
    ...overrides,
  };
}

describe('openFeedbackCounts', () => {
  it('is empty while feedback has not been read', () => {
    expect(openFeedbackCounts(null)).toEqual(new Map());
  });

  it('counts pending and approved threads that are not resolved', () => {
    const counts = openFeedbackCounts([
      {
        slide: 3,
        threads: [
          thread({ id: 'a', approvalStatus: 'pending' }),
          thread({ id: 'b', approvalStatus: 'approved' }),
        ],
      },
    ]);
    expect(counts.get(3)).toEqual({ open: 2, waiting: 1 });
  });

  it('excludes resolved and rejected threads', () => {
    const counts = openFeedbackCounts([
      {
        slide: 1,
        threads: [
          thread({ id: 'a', resolved: true }),
          thread({ id: 'b', approvalStatus: 'rejected', rejectionReason: 'Out of scope' }),
          thread({ id: 'c' }),
        ],
      },
    ]);
    expect(counts.get(1)).toEqual({ open: 1, waiting: 0 });
  });

  it('leaves out a slide whose open count is zero, so the map has no zero entries', () => {
    const counts = openFeedbackCounts([
      { slide: 1, threads: [thread({ resolved: true })] },
      { slide: 2, threads: [] },
    ]);
    expect(counts.has(1)).toBe(false);
    expect(counts.has(2)).toBe(false);
    expect(counts.size).toBe(0);
  });
});
