import { useEffect, useRef, useState } from 'react';
import { SideCard } from '../../pages/deck/SideCard';
import { listQuickPolls } from '../api';
import type { QuickPollItem, QuickPollList } from '../types';
import { QuickPollRow } from './QuickPollRow';
import { QUICK_DECK_TEST_IDS as IDS } from './testIds';

const NAME = 'Quick polls from your last talk';
const LOAD_FAILED = "Couldn't load your quick polls.";

// The deck page's card of the last talk's quick polls (SW-619 C9), for a person who can present the deck. It reads
// GET /api/decks/{deckId}/quick-polls on mount, whenever `revision` changes and after a save, and draws nothing when the
// last talk had none. Mount it keyed by deck.
export function QuickPollsCard({
  deckId,
  revision,
  onSaved,
}: {
  deckId: string;
  revision: number;
  // A save can add a slide to the deck.
  onSaved(): void;
}) {
  const [list, setList] = useState<QuickPollList | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // One counter numbers every read and save: only an answer newer than the last one applied is shown.
  const requests = useRef(0);
  const applied = useRef(0);
  // Set by Try again, whose button goes when the read works.
  const retried = useRef(false);
  const [answered, setAnswered] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const none = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let current = true;
    const number = ++requests.current;
    listQuickPolls(deckId).then(
      (next) => {
        if (!current || number < applied.current) return;
        applied.current = number;
        setList(next);
        setFailed(false);
        if (retried.current) setAnswered(true);
      },
      () => {
        if (!current || number < applied.current) return;
        applied.current = number;
        retried.current = false;
        setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [deckId, revision, attempt]);

  useEffect(() => {
    if (!answered || !retried.current) return;
    retried.current = false;
    // Below lg the card's own heading is hidden; focus then goes to the first thing in the card.
    const target = none.current ?? title.current;
    target?.focus();
    if (document.activeElement !== target) target?.closest('section')?.focus();
  }, [answered]);

  const polls = list?.polls ?? [];
  // After Try again, "there were none" is said once: a card that just vanished would drop the focus.
  if (!failed && polls.length === 0 && !answered) return null;

  const saved = (item: QuickPollItem) => {
    // A read begun before the save would show the poll as not saved.
    applied.current = ++requests.current;
    setList(
      (current) =>
        current && {
          ...current,
          polls: current.polls.map((poll) => (poll.id === item.id ? item : poll)),
        },
    );
    setAttempt((value) => value + 1);
    onSaved();
  };

  return (
    // A card with only a failure to show goes to the foot of the column, so it moves nothing else.
    <div className={polls.length === 0 ? 'order-last' : undefined}>
      <SideCard anchor="quick-polls" name={NAME}>
        <section
          data-testid={IDS.card}
          aria-label={NAME}
          tabIndex={-1}
          className="panel grid grid-cols-1 gap-3 p-4 text-meta focus-visible:outline-2 focus-visible:outline-accent"
        >
          <h2
            ref={title}
            tabIndex={-1}
            className="rounded-sm text-base font-semibold text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            {NAME}
          </h2>
          {polls.length > 0 && (
            <>
              <p data-testid={IDS.played} className="text-ink-muted">
                {list!.playedOn} · {list!.joined} joined
              </p>
              <ul className="grid grid-cols-1 gap-3">
                {polls.map((poll) => (
                  <QuickPollRow
                    key={poll.id}
                    deckId={deckId}
                    poll={poll}
                    onSaved={saved}
                    onRefused={() => setAttempt((value) => value + 1)}
                  />
                ))}
              </ul>
            </>
          )}
          {!failed && polls.length === 0 && (
            <p ref={none} data-testid={IDS.none} tabIndex={-1} className="text-ink-muted">
              Your last talk had no quick polls.
            </p>
          )}
          {failed && (
            <div className="grid justify-items-start gap-2">
              <p data-testid={IDS.loadError} role="alert" className="text-bad">
                {LOAD_FAILED}
              </p>
              <button
                type="button"
                data-testid={IDS.retry}
                className="btn-ghost tap"
                onClick={() => {
                  retried.current = true;
                  setAnswered(false);
                  setAttempt((value) => value + 1);
                }}
              >
                Try again
              </button>
            </div>
          )}
        </section>
      </SideCard>
    </div>
  );
}
