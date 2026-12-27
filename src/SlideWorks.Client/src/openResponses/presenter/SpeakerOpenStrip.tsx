import { useEffect, useRef } from 'react';
import type { OpenResponsePhase } from '../types';
import { StripLine } from '../../polls/presenter/PollStrip';
import { OFF_LOOK, useStripFold } from '../../remote/speaker/StripFold';
import { PRESENTER_CLOCK_TEST_IDS } from '../../time/testIds';
import { OPEN_PRESENTER_IDS as IDS } from './testIds';
import { useKeptFocus } from './useKeptFocus';
import { useOpenResponsePanel } from './useOpenResponseControl';

const PHASE: Readonly<Record<OpenResponsePhase, string>> = {
  draft: 'Draft',
  open: 'Open',
  closed: 'Closed',
};

const BUTTON =
  'grid min-h-12 min-w-11 place-items-center rounded-[9px] border px-2 text-center text-xs leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-disabled:opacity-60 forced-colors:border-2 ' +
  OFF_LOOK;

// The open-response strip on the presenter's phone, beside the poll strip. It folds to one line with the state and the
// guest count; open, it has the same controls as the panel, with no keys, and the sentence for a failure.
// Nothing, and no space, on a slide that is not a word cloud or open text.
export function SpeakerOpenStrip({ deckId }: { deckId: string }) {
  const value = useOpenResponsePanel(deckId);
  const { control, error, errorFrom } = value;
  const { root, busy, run } = useKeptFocus(control?.phase);
  // Only a refused action opens the strip, not a failed read or watch.
  const refused = errorFrom === 'action';
  const { open, toggle, rootClass } = useStripFold({ forceOpen: refused });
  const act = (action: () => Promise<void>, used: HTMLElement) => void run(action, used);
  // Why a tap was refused comes into view: the foot of a long strip can be below the screen.
  const messageRef = useRef<HTMLParagraphElement>(null);
  const phase = control?.phase;
  useEffect(() => {
    if (open && refused) messageRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, refused, error, phase]);

  if (control === null && error === null) return null;

  const name = control?.kind === 'open-text' ? 'Open text' : 'Word cloud';

  const toggleFold = () => {
    // Folding takes the controls away: focus inside the strip goes to the line, not to the page.
    if (open && root.current?.contains(document.activeElement))
      root.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    toggle();
  };

  return (
    <section
      ref={root}
      tabIndex={-1}
      data-testid={IDS.strip}
      aria-label={control ? `${name}, ${control.phase}` : name}
      className={`${rootClass} grid grid-cols-1 content-start rounded-xl border border-white/10 bg-white/5 outline-none`}
    >
      {control !== null && (
        <StripLine
          testId={IDS.fold}
          state={`Answers ${control.phase}`}
          count={`${control.guests} ${control.guests === 1 ? 'guest' : 'guests'}`}
          clock={control.clock}
          stale={errorFrom === 'read' || errorFrom === 'watch'}
          open={open}
          onToggle={toggleFold}
        />
      )}
      {control !== null && open && (
        <div className="grid grid-cols-1 gap-2 px-3 pb-2">
          <p className="flex flex-wrap items-baseline gap-2 text-sm">
            <span data-testid={IDS.phase}>{PHASE[control.phase]}</span>
            <span data-testid={IDS.guests} className="text-slate-400">
              {control.guests === 1 ? '1 guest submitted' : `${control.guests} guests submitted`}
            </span>
          </p>
          <ul aria-label="Entries" className="grid grid-cols-1 gap-1">
            {control.entries.map((entry) => (
              <li key={entry.number} data-entry-number={entry.number} className="flex gap-2">
                <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                  {entry.text}
                  {entry.hidden ? ' · Hidden' : ''}
                </span>
                <button
                  type="button"
                  data-testid={entry.hidden ? IDS.restore(entry.number) : IDS.hide(entry.number)}
                  aria-label={entry.hidden ? `Restore ${entry.text}` : `Hide ${entry.text}`}
                  aria-disabled={busy || undefined}
                  className={`${BUTTON} border-white/10 bg-white/10 text-slate-100`}
                  onClick={(event) =>
                    act(
                      () => (entry.hidden ? value.restore(entry.number) : value.hide(entry.number)),
                      event.currentTarget,
                    )
                  }
                >
                  {entry.hidden ? 'Restore' : 'Hide'}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {control.phase === 'draft' && (
              <button
                type="button"
                data-testid={IDS.open}
                aria-label={`Open ${name}`}
                aria-disabled={busy || undefined}
                className={`${BUTTON} border-transparent bg-[#3b5bdb] text-white`}
                onClick={(event) => act(() => value.open(), event.currentTarget)}
              >
                Open
              </button>
            )}
            {control.phase === 'open' && (
              <button
                type="button"
                data-testid={IDS.close}
                aria-label={`Close ${name}`}
                aria-disabled={busy || undefined}
                className={`${BUTTON} border-red-300/40 bg-red-600/25 text-red-200`}
                onClick={(event) => act(() => value.close(), event.currentTarget)}
              >
                Close
              </button>
            )}
            {control.phase === 'open' && control.clock && (
              <button
                type="button"
                data-testid={PRESENTER_CLOCK_TEST_IDS.add}
                aria-label={`Add 10 seconds: ${name}`}
                aria-disabled={busy || undefined}
                className={`${BUTTON} border-white/10 bg-white/10 text-slate-100`}
                onClick={(event) => act(() => value.addTime(), event.currentTarget)}
              >
                Add 10 seconds
              </button>
            )}
            {control.phase === 'closed' && (
              <button
                type="button"
                data-testid={IDS.newRound}
                aria-label={`New round: ${name}`}
                aria-disabled={busy || undefined}
                className={`${BUTTON} border-white/10 bg-white/10 text-slate-100`}
                onClick={(event) => act(() => value.newRound(), event.currentTarget)}
              >
                New round
              </button>
            )}
          </div>
        </div>
      )}
      {/* With no round read yet there is no line to say it, so the sentence is all there is. */}
      {error !== null && (open || control === null) && (
        <p
          ref={messageRef}
          data-testid={IDS.error}
          role="alert"
          className="px-3 pb-2 text-sm text-red-300"
        >
          {error}
        </p>
      )}
    </section>
  );
}
