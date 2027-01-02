import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useDeckRealtime } from '../realtime/useDeckRealtime';

// SW-2070's contract: GET .../feedback, grouped by slide; POST to create a thread, reply, approve, reject (with an
// optional reason) and reopen. Mirrored here because no generated client exists for it yet (api/types.ts style
// generation is for a later wave, if ever): every route below is called by its literal string path.

export type FeedbackApprovalStatus = 'pending' | 'approved' | 'rejected';

export type FeedbackReply = {
  id: string;
  authorName: string;
  byAgent: boolean;
  isMe: boolean;
  body: string;
  approvalStatus: FeedbackApprovalStatus;
  rejectionReason: string | null;
  atLabel: string;
};

export type FeedbackThread = {
  id: string;
  authorName: string;
  byAgent: boolean;
  isMe: boolean;
  body: string;
  approvalStatus: FeedbackApprovalStatus;
  rejectionReason: string | null;
  resolved: boolean;
  atLabel: string;
  replies: FeedbackReply[];
};

export type FeedbackSlideThreads = { slide: number; threads: FeedbackThread[] };

type FeedbackView = { slides: FeedbackSlideThreads[] };

export type UseFeedbackResult = {
  // null until the first read lands (or fails).
  slides: FeedbackSlideThreads[] | null;
  loading: boolean;
  // The last failed read or write's message, or null. A read failure is replaced by the next successful read; a
  // write failure stays until the next call of any kind.
  error: string | null;
  create(slide: number, body: string): Promise<void>;
  reply(threadId: string, body: string): Promise<void>;
  approve(threadId: string): Promise<void>;
  reject(threadId: string, reason?: string): Promise<void>;
  reopen(threadId: string): Promise<void>;
};

function feedbackPath(deckId: string): string {
  return `/api/decks/${encodeURIComponent(deckId)}/feedback`;
}

const READ_FAILED = "Couldn't load feedback. Check your connection and try again.";
const WRITE_FAILED = "That didn't go through. Check your connection and try again.";

// The deck's feedback, by slide (SW-2070). Reads GET .../feedback on mount and on deck change; a write (create,
// reply, approve, reject, reopen) sends its route and, once it settles, re-reads so every caller sees the server's
// own state — the contract gives no response shape for a write, so this never guesses one. It also re-reads on a
// live feedbackChanged event on the deck's existing realtime subscription. That event isn't a member of the typed
// DeckEvent union yet (wave 0.1 adds it to realtime/deckEvents.ts): the comparison below widens the callback's event
// locally instead of importing and switching on DeckEvent, so this hook compiles standalone in wave 0.
//
// Returns plain data and callbacks only: the deck page's author panel and the player call useFeedback(deckId)
// themselves and pass the result on as props. A null deckId is feedback turned off (the player during a live talk): it
// holds no threads, reads nothing and joins nothing, and a write that settles after it was turned off re-reads nothing.
export function useFeedback(deckId: string | null): UseFeedbackResult {
  const [slides, setSlides] = useState<FeedbackSlideThreads[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latestDeck = useRef(deckId);
  useEffect(() => {
    latestDeck.current = deckId;
  }, [deckId]);

  // A new deck starts from nothing: no other deck's threads or message show, and no stale read lands on it
  // (same render-time reset as QaControlLive's shownDeck).
  const [shownDeck, setShownDeck] = useState(deckId);
  if (shownDeck !== deckId) {
    setShownDeck(deckId);
    setSlides(null);
    setLoading(true);
    setError(null);
  }

  // A promise chain, not async/await: the setState calls below run inside .then/.catch callbacks rather than
  // directly in the calling effect's body (same shape as QaControlLive's `read`), which is what an effect calling
  // this is allowed to do.
  const refetch = useCallback(() => {
    const forDeck = deckId;
    if (forDeck === null || latestDeck.current !== forDeck) return Promise.resolve();
    return api.get<FeedbackView>(feedbackPath(forDeck)).then(
      (view) => {
        if (latestDeck.current !== forDeck) return;
        setSlides(view.slides);
        // A successful read ends only its own failure message; a write's own message (set below) stays until the
        // next call of any kind, same as QaControlLive.
        setError((shown) => (shown === READ_FAILED ? null : shown));
        setLoading(false);
      },
      () => {
        if (latestDeck.current !== forDeck) return;
        setError((shown) => shown ?? READ_FAILED);
        setLoading(false);
      },
    );
  }, [deckId]);

  useEffect(() => {
    void refetch();
  }, [deckId, refetch]);

  useDeckRealtime(deckId ?? '', (event) => {
    const widened = event as unknown as { type: string; deckId: string };
    if (widened.type === 'feedbackChanged') void refetch();
  });

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
        setError(null);
      } catch {
        setError(WRITE_FAILED);
      }
      await refetch();
    },
    [refetch],
  );

  const path = feedbackPath(deckId ?? '');

  return {
    slides,
    loading,
    error,
    create: (slide, body) => run(() => api.post(path, { slide, body })),
    reply: (threadId, body) => run(() => api.post(`${path}/${threadId}/reply`, { body })),
    approve: (threadId) => run(() => api.post(`${path}/${threadId}/approve`)),
    reject: (threadId, reason) =>
      run(() =>
        api.post(`${path}/${threadId}/reject`, reason === undefined ? undefined : { reason }),
      ),
    reopen: (threadId) => run(() => api.post(`${path}/${threadId}/reopen`)),
  };
}
