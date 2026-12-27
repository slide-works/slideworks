import { useEffect, useRef, useState } from 'react';
import { useCalmAnnouncement } from '../../polls/guest/useCalmAnnouncement';
import { StripFoldButton, useStripFold } from '../../remote/speaker/StripFold';
import { QA_STRIP_TEST_IDS as IDS } from '../testIds';
import type { QaQuestion } from '../types';
import { QaStripSheet, type StripAction } from './QaStripSheet';
import { useQaControl } from './useQaControl';

type Props = {
  deckId: string;
};

// A failed read or watch of the questions, which the strip may show: it changes what the phone shows. Any other message
// in the provider's shared `error` belongs to a call some other part made (the presenter window's settings, say).
const FEED_FAILURE = /^(Live question updates aren't reaching|Couldn't load the questions)/;

const BUTTON =
  'grid min-h-11 min-w-11 place-items-center rounded-[9px] border px-1 text-center text-xs leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-busy:opacity-60 disabled:border-dashed disabled:border-white/30 disabled:bg-transparent disabled:text-slate-400 forced-colors:border-2';
const PLAIN = `${BUTTON} border-white/10 bg-white/10 text-slate-100`;
const PRIMARY = `${BUTTON} border-transparent bg-[#3b5bdb] text-white`;

// The question the strip is about: the one on screen, else the top open one (most votes, ties to the older).
function featured(questions: QaQuestion[], onScreen: number | null): QaQuestion | null {
  const shown = questions.find((q) => q.number === onScreen && q.state === 'open' && !q.hidden);
  if (shown !== undefined) return shown;
  const open = questions.filter((q) => q.state === 'open' && !q.hidden);
  return open.reduce<QaQuestion | null>(
    (top, q) => (top === null || q.votes > top.votes ? q : top),
    null,
  );
}

// The sheet's order: what waits for review first, then the open ones, each by votes and then by age.
function sheetOrder(questions: QaQuestion[]): QaQuestion[] {
  return questions
    .filter((q) => !q.hidden && (q.state === 'open' || q.state === 'waiting'))
    .sort(
      (a, b) =>
        Number(b.state === 'waiting') - Number(a.state === 'waiting') ||
        b.votes - a.votes ||
        a.number - b.number,
    );
}

// The questions strip on the presenter's phone remote (SW-9 Q9), under SW-6's poll strip. It folds to one line with the
// open and to-review counts; open, it adds the question on screen, or else the top open one, with its votes and counts;
// Show or Take off and Answered; and "All 6", which opens a sheet with the open and to-review questions and their
// buttons. Nothing, and no space, when the deck is not live or has questions off.
export function QaStrip({ deckId }: Props) {
  const { control, error, show, unshow, answer, approve, hide } = useQaControl(deckId);
  const root = useRef<HTMLElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // A tap is ignored while its call is in flight: a second tap would only come back refused.
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  // The message the last action of this strip settled with, from the value that call returned, not the shared error.
  const [outcome, setOutcome] = useState<string | null>(null);
  // Set when a tap settled or the sheet closed: the next render moves focus off the page body (and, after Show or
  // Take off, off the button that now reads Answered or Show). `after` is the action that settled.
  const refocus = useRef(false);
  const after = useRef<StripAction | null>(null);
  const [settled, setSettled] = useState(0);
  const hidden =
    control === null ||
    !control.live ||
    control.round === null ||
    control.settings.questions === 'off';
  const announced = useCalmAnnouncement(
    control === null ? '' : `${control.counts.open} open, ${control.counts.waiting} to review`,
  );

  // What the phone shows for a failure: this strip's own last call, else a failed read or watch.
  const failure = outcome ?? (error !== null && FEED_FAILURE.test(error) ? error : null);
  const { open, toggle, rootClass } = useStripFold({ forceOpen: !hidden && failure !== null });

  // The strip draws nothing now: the sheet and the last message must not come back with the deck.
  useEffect(() => {
    if (!hidden) return;
    setSheetOpen(false);
    setOutcome(null);
  }, [hidden]);

  // Once the answer is drawn: after Show or Take off the focused button is the same element and now reads another
  // action, so a late second tap would press that: focus goes to the other button, which only undoes the first. A
  // button that is gone (the last open question was answered, or the sheet closed with All gone or folded away) leaves
  // focus on the page body: it goes to the strip's main button, else the fold button of a folded strip, else the strip.
  useEffect(() => {
    if (!refocus.current || sheetOpen || root.current === null) return;
    refocus.current = false;
    const active = document.activeElement;
    const settledAction = after.current;
    after.current = null;
    if (active !== document.body && !root.current.contains(active)) return;
    const other =
      settledAction === 'show' ? IDS.takeOff : settledAction === 'unshow' ? IDS.show : null;
    const target =
      other === null ? null : root.current.querySelector<HTMLElement>(`[data-testid="${other}"]`);
    if (target !== null) target.focus();
    else if (active === document.body)
      (
        root.current.querySelector<HTMLElement>('button:not([aria-expanded]):enabled') ??
        (open ? null : root.current.querySelector<HTMLElement>('[aria-expanded]:enabled')) ??
        root.current
      ).focus();
  }, [settled, control, sheetOpen, open]);

  if (hidden) return null;

  const actions: Record<StripAction, (number: number) => Promise<string | null>> = {
    show,
    unshow,
    answer,
    approve,
    hide,
  };
  const run = async (action: StripAction, number: number) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setOutcome(null);
    try {
      const message = (await actions[action](number)) as string | null;
      if (message !== null) setOutcome(message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
    refocus.current = true;
    after.current = action;
    setSettled((n) => n + 1);
  };
  const toggleFold = () => {
    // Folding takes the controls away: focus inside the strip goes to the line, not to the page.
    if (open && root.current?.contains(document.activeElement))
      root.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    toggle();
  };

  const { counts } = control;
  const summary =
    counts.open === 0 && counts.waiting === 0
      ? 'No open questions'
      : `Questions · ${counts.open} open${counts.waiting > 0 ? ` · ${counts.waiting} to review` : ''}`;
  const question = featured(control.questions, control.onScreen);
  const total = counts.open + counts.waiting;
  const up = question !== null && question.onScreen;
  const button = (testId: string, label: string, action: StripAction, look: string) => (
    <button
      type="button"
      data-testid={testId}
      aria-label={`${label}: ${question!.text}`}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      className={look}
      onClick={() => void run(action, question!.number)}
    >
      {label}
    </button>
  );

  return (
    <section
      ref={root}
      tabIndex={-1}
      data-testid={IDS.strip}
      aria-label="Questions"
      // A folded line with something to review needs more than half of a 320 px remote to stay short of three lines, so
      // there it takes a row of its own.
      className={`${rootClass}${!open && counts.waiting > 0 ? ' basis-[11rem]!' : ''} relative grid grid-cols-1 content-start rounded-xl border border-gray-800 bg-[#111827] outline-none`}
    >
      <StripFoldButton testId={IDS.fold} label={summary} open={open} onToggle={toggleFold}>
        {summary}
      </StripFoldButton>
      {open && (
        <div className="grid grid-cols-1 gap-2 px-2.5 pb-2.5">
          {question === null ? (
            <p data-testid={IDS.empty} className="py-1 text-sm text-slate-300">
              No open questions
              {counts.waiting > 0 && (
                <span data-testid={IDS.counts} className="text-slate-400">
                  {' · '}
                  {counts.waiting} to review
                </span>
              )}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {up && (
                  <span
                    data-testid={IDS.onScreen}
                    className="rounded-full border border-[#4ade80] px-2 py-0.5 text-xs font-semibold text-[#86efac] forced-colors:border-2"
                  >
                    On screen
                  </span>
                )}
                <b data-testid={IDS.votes} className="font-mono text-lg leading-none">
                  {question.votes}
                </b>
                <span data-testid={IDS.counts} className="text-xs text-slate-400">
                  votes · {counts.open} open
                  {counts.waiting > 0 && ` · ${counts.waiting} to review`}
                </span>
              </div>
              <p
                data-testid={IDS.text}
                className="line-clamp-2 text-sm leading-snug [overflow-wrap:anywhere] text-slate-100"
              >
                {question.text}
              </p>
            </>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            {question !== null &&
              (up ? (
                <>
                  {button(IDS.answer, 'Answered', 'answer', PRIMARY)}
                  {button(IDS.takeOff, 'Take off', 'unshow', PLAIN)}
                </>
              ) : (
                <>
                  {button(IDS.show, 'Show', 'show', PRIMARY)}
                  {button(IDS.answer, 'Answered', 'answer', PLAIN)}
                </>
              ))}
            {total > 0 && (
              <button
                type="button"
                data-testid={IDS.all}
                aria-haspopup="dialog"
                onClick={() => setSheetOpen(true)}
                className={`${PLAIN} col-start-3`}
              >
                All {total}
              </button>
            )}
          </div>
          {failure !== null && !sheetOpen && (
            <p data-testid={IDS.error} role="alert" className="text-sm text-red-300">
              {failure}
            </p>
          )}
        </div>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {announced}
      </span>
      {sheetOpen && (
        <QaStripSheet
          questions={sheetOrder(control.questions)}
          error={failure}
          onAction={run}
          onClose={() => {
            refocus.current = true;
            after.current = null;
            setSheetOpen(false);
          }}
        />
      )}
    </section>
  );
}
