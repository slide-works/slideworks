import { useEffect, useState } from 'react';
import { getAnswerPage } from '../api';
import type { TextAnswer } from '../types';
import { failureOf } from '../useResultsRead';

// What has been read of an opened list: this many pages, as they were at `readAt`.
type Held = { readAt: number; pages: number; answers: TextAnswer[]; next: number | null };

const CLOSED = { want: 0, attempt: 0 };

// A failure with one of these takes the answers read so far away (SW-12 K11, D13).
const ENDS_THE_LIST: (number | null)[] = [401, 403, 404];

// Every answer of a round of texts, a page at a time (SW-12 K4). The list starts closed, and again when the round
// changes. When `readAt` goes up an open list is read again from its start, as far as it was open, and replaced in
// one go (K11). A page asked for before that is dropped.
export function useAllAnswers(deckId: string, roundId: string, readAt: number) {
  const [asked, setAsked] = useState({ ...CLOSED, roundId });
  const [held, setHeld] = useState<Held | null>(null);
  const [failed, setFailed] = useState<{ readAt: number; attempt: number; message: string } | null>(
    null,
  );
  if (asked.roundId !== roundId) {
    setAsked({ ...CLOSED, roundId });
    setHeld(null);
    setFailed(null);
  }
  const { want, attempt } = asked;
  // A failure stays up while it is tried again, until that works, and goes with the next refresh.
  const problem = failed?.readAt === readAt ? failed.message : null;
  const stopped = failed?.readAt === readAt && failed.attempt === attempt;
  const fresh = held?.readAt === readAt;
  const behind = !fresh || (held.pages < want && held.next !== null);
  const reading = asked.roundId === roundId && want > 0 && behind && !stopped;

  useEffect(() => {
    if (!reading) return;
    let current = true;
    // From the start, unless only the next page is missing.
    let read: Held =
      held?.readAt === readAt ? held : { readAt, pages: 0, answers: [], next: 0 as number | null };
    void (async () => {
      try {
        while (read.pages < want && read.next !== null) {
          const page = await getAnswerPage(deckId, roundId, read.next);
          if (!current) return;
          read = {
            readAt,
            pages: read.pages + 1,
            answers: [...read.answers, ...page.answers],
            next: page.next,
          };
        }
        setHeld(read);
        setFailed(null);
      } catch (error) {
        if (!current) return;
        const { status, message } = failureOf(error);
        if (ENDS_THE_LIST.includes(status)) setHeld(null);
        setFailed({ readAt, attempt, message });
      }
    })();
    return () => {
      current = false;
    };
  }, [reading, deckId, roundId, readAt, want, attempt, held]);

  const close = () => {
    setAsked({ ...CLOSED, roundId });
    setHeld(null);
    setFailed(null);
  };

  return {
    open: want > 0,
    // Null until the first page is there.
    answers: held?.answers ?? null,
    hasMore: held !== null && held.next !== null,
    reading,
    problem: want > 0 ? problem : null,
    show: () => setAsked({ roundId, want: 1, attempt }),
    close,
    more: () => {
      if (held && !reading) setAsked({ roundId, want: held.pages + 1, attempt });
    },
    retry: () => setAsked({ roundId, want, attempt: attempt + 1 }),
  };
}
