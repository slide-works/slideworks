import { useLayoutEffect, useRef } from 'react';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { hiddenLine } from '../words';
import { useAllAnswers } from './useAllAnswers';
import { useFocusRescue } from './useFocusRescue';

export function Texts({ answers, round, deckId, readAt }: KindProps<'texts'>) {
  const all = useAllAnswers(deckId, round.id, readAt);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);
  // How many answers there were when `Show 100 more` or `Try again` was pressed, until that read is done.
  const pressedAt = useRef<number | null>(null);
  // The first answer that came, else the button that is left, else the card's list.
  const rescue = useFocusRescue(() => {
    const first =
      pressedAt.current === null
        ? undefined
        : box.current?.querySelectorAll('li')[pressedAt.current];
    pressedAt.current = null;
    return first ?? (toggle.current?.isConnected ? toggle.current : box.current);
  });
  // A focused answer that goes, hidden meanwhile: the focus goes to the one that took its place.
  const keep = useFocusRescue((was) => {
    const items = box.current?.querySelectorAll('li');
    return items?.[Math.min(was, items.length - 1)] ?? box.current;
  });
  // `Show fewer` was pressed: the button is brought back into view once the list is short.
  const closed = useRef(false);
  // Runs after the two rescues above, which still need `pressedAt`.
  useLayoutEffect(() => {
    if (!all.waiting) pressedAt.current = null;
    if (!closed.current) return;
    closed.current = false;
    const left = toggle.current?.isConnected ? toggle.current : box.current;
    left?.scrollIntoView({ block: 'nearest' });
  });
  // The card's first five show until the first page is there.
  const shown = all.answers ?? answers.answers;
  const toggles = answers.total > 0 && (all.open || answers.total > answers.answers.length);
  const onToggle = (button: HTMLButtonElement) => {
    toggle.current = button;
    pressedAt.current = null;
    if (!all.open) return all.show();
    all.close();
    closed.current = true;
    // With no more than the card holds, the button goes with the list.
    if (answers.total <= answers.answers.length) box.current?.focus({ preventScroll: true });
  };

  return (
    <div ref={box} tabIndex={-1} className="text-meta" data-testid={IDS.texts}>
      {/* Two tiles to a row, one where that would make them narrower than 15rem. */}
      {answers.total > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(15rem,50%_-_0.25rem)),1fr))] gap-2">
          {shown.map((answer) => (
            <li
              key={answer.number}
              ref={keep}
              tabIndex={-1}
              dir="auto"
              className="min-w-0 rounded-md bg-panel-2 px-3 py-2 text-left wrap-anywhere whitespace-pre-wrap text-ink"
              data-testid={IDS.text}
            >
              {answer.text}
            </li>
          ))}
        </ul>
      )}
      {answers.total > 0 && all.waiting && (
        <p role="status" className="py-1 text-ink-muted">
          Loading…
        </p>
      )}
      {answers.total > 0 && all.problem !== null && (
        <p role="alert" className="py-1 text-bad" data-testid={IDS.textsFailed}>
          {all.problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 empty:hidden">
        {/* One button for both, so that the focus stays on it when a page fails and when it is asked for again. */}
        {answers.total > 0 && all.open && (all.problem !== null || all.hasMore) && (
          <button
            ref={rescue}
            type="button"
            className="btn-ghost"
            aria-disabled={all.waiting}
            data-testid={all.problem === null ? IDS.textsMore : IDS.textsRetry}
            onClick={() => {
              if (all.waiting) return;
              pressedAt.current = shown.length;
              if (all.problem === null) all.more();
              else all.retry();
            }}
          >
            {all.problem === null ? 'Show 100 more' : 'Try again'}
          </button>
        )}
        {toggles && (
          <button
            ref={rescue}
            type="button"
            className="btn-ghost"
            aria-expanded={all.open}
            data-testid={IDS.textsToggle}
            onClick={(event) => onToggle(event.currentTarget)}
          >
            {all.open ? 'Show fewer' : `Show all ${answers.total} answers`}
          </button>
        )}
        {answers.hidden > 0 && (
          <p className="text-ink-muted" data-testid={IDS.hidden}>
            {hiddenLine(answers.hidden, 'answers')}
          </p>
        )}
      </div>
    </div>
  );
}
