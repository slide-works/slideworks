import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OFF_LOOK, StripFoldButton, useStripFold } from '../../remote/speaker/StripFold';
import { TimeLeft } from '../../time/presenter/TimeLeft';
import { PRESENTER_CLOCK_TEST_IDS } from '../../time/testIds';
import type { RoundClock } from '../../time/types';
import { useCountdown } from '../../time/useCountdown';
import type { PollPhase } from '../types';
import { useCalmAnnouncement } from '../guest/useCalmAnnouncement';
import { POLL_STRIP_TEST_IDS } from '../testIds';
import { inQuestionWords, POLL_READ_FAILED, POLL_WATCH_FAILED } from './pollMessages';
import { useIsQuizView } from '../../quiz/presenter/QuizShowContext';
import { QuizStrip } from '../../quiz/presenter/QuizStrip';
import { availablePollActions } from './PollPanelButtons';
import { usePollControl } from './usePollControl';
import { QUESTION_ACTIONS } from '../../questions/presenter/questionWords';

const PHASE_LABEL: Record<PollPhase, string> = { draft: 'Draft', open: 'Open', closed: 'Closed' };

const BUTTON =
  'grid min-h-12 min-w-11 place-items-center [@media(max-height:600px)]:min-h-11 rounded-[9px] border px-1 text-center text-xs leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-busy:opacity-60 forced-colors:border-2 ' +
  OFF_LOOK;
const PLAIN = `${BUTTON} border-white/10 bg-white/10 text-slate-100`;
const PRIMARY = `${BUTTON} border-transparent bg-[#3b5bdb] text-white`;
const STOP = `${BUTTON} border-red-300/40 bg-red-600/25 text-red-200`;

// How long taps are ignored after a tap or after the phase changes under the thumb. A control that appears where the
// last tap landed (Close where Open was, on a double tap or a fast response) must not take that tap. The buttons are
// not drawn disabled for this time, so the strip does not flicker.
const TAP_GUARD_MS = 500;

// A strip's one line on the remote: how the round stands and, with a time limit, the time left. It serves the
// open-response strip too. `count` is what was last heard from guests. `stale` (a read or the live watch failed) ends
// the line with "not updating"; with a clock as well, the count, out of date by then, makes room.
export function StripLine({
  testId,
  state,
  count,
  clock,
  stale,
  open,
  onToggle,
}: {
  testId: string;
  state: string;
  count: string;
  clock: RoundClock | null | undefined;
  stale: boolean;
  open: boolean;
  onToggle(): void;
}) {
  const countdown = useCountdown(clock);
  const summary = stale && clock ? state : `${state} · ${count}`;
  const ending = stale ? ' · not updating' : '';
  return (
    <StripFoldButton
      testId={testId}
      label={`${summary}${countdown ? ` · ${countdown.seconds} s left` : ''}${ending}`}
      open={open}
      onToggle={onToggle}
    >
      {summary}
      {clock && (
        <>
          {' · '}
          <TimeLeft clock={clock} />
        </>
      )}
      {ending}
    </StripFoldButton>
  );
}

// The poll strip on the presenter's phone remote (SW-6 V8), between the slide and the notes. It folds to one line with
// the state and the answer count; open, it adds the rate and the controls the phase allows. Nothing at all, and no
// space, on a slide with no poll.
//
// On a short screen (height up to 600 px) the strip is compact. An error is a message at the foot of the open strip,
// under the controls so that none of them moves; the middle of the remote scrolls, so Next and the row below it stay.
// The message's dismiss button, or the next tap on a control, clears it. A folded strip shows no message: a failed read
// or watch ends its line with "not updating", and a refused action opens it.
//
// Columns: Close in the first, Reveal and Show answer in the second, Add 10 seconds (a round with a time limit), Open and
// New round in the third, so Close never shares a column with Open or New round. The tap guard covers the rest.
export function PollStrip({ deckId }: { deckId: string }) {
  const { control } = usePollControl(deckId);
  // A quiz slide has its own strip (SW-11).
  if (useIsQuizView(control)) return <QuizStrip deckId={deckId} />;
  return <PollOnlyStrip deckId={deckId} />;
}

function PollOnlyStrip({ deckId }: { deckId: string }) {
  const { control, open, close, reveal, showAnswer, newRound, addTime, error } =
    usePollControl(deckId);
  const stripRef = useRef<HTMLElement>(null);
  // Whether focus was last inside the strip, to tell a button that went away under the presenter's thumb (the phase
  // moved on) from focus the presenter put elsewhere.
  const focusInside = useRef(false);
  // A tap is ignored while its call is in flight: a second tap would only come back refused.
  const [busy, setBusy] = useState(false);
  // Whether the presenter dismissed the error showing now. It resets when the provider clears the error (the next call,
  // or a new slide), so the next error always shows, the same sentence included.
  const [dismissed, setDismissed] = useState(false);
  if (error === null && dismissed) setDismissed(false);
  const stale = error === POLL_READ_FAILED || error === POLL_WATCH_FAILED;
  const refused = error !== null && !stale && !dismissed;
  const messageRef = useRef<HTMLDivElement>(null);
  const { open: unfolded, toggle, rootClass } = useStripFold({ forceOpen: refused });
  const phase = control?.phase;
  const announced = useCalmAnnouncement(
    control === null ? '' : `${control.answered} ${control.answered === 1 ? 'answer' : 'answers'}`,
  );
  // Taps are ignored while this is true; a timer ends it, so no clock is read.
  const guarded = useRef(false);
  const guardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guard = () => {
    guarded.current = true;
    if (guardTimer.current !== null) clearTimeout(guardTimer.current);
    guardTimer.current = setTimeout(() => {
      guarded.current = false;
      guardTimer.current = null;
    }, TAP_GUARD_MS);
  };
  // The poll the thumb is looking at: a new slide, round or phase starts the guard (not the first one on the page).
  const poll = control === null ? 'none' : `${control.slide}:${control.number}:${control.phase}`;
  const lastPoll = useRef(poll);
  useEffect(() => {
    if (lastPoll.current !== poll) {
      lastPoll.current = poll;
      guard();
    }
    // guard only touches refs
  }, [poll]);
  useEffect(
    () => () => {
      if (guardTimer.current !== null) clearTimeout(guardTimer.current);
    },
    [],
  );

  // A folded strip moves no focus.
  useEffect(() => {
    if (unfolded && focusInside.current && document.activeElement === document.body)
      stripRef.current?.focus();
  }, [phase, unfolded]);

  // Why a tap was refused comes into view: on a short screen the foot of the strip can be below it. A new phase can move
  // the foot.
  useEffect(() => {
    if (unfolded && refused) messageRef.current?.scrollIntoView({ block: 'nearest' });
  }, [unfolded, refused, error, phase]);

  if (control === null) return null;
  const { answered, joined, question, ask } = control;
  const run = (action: () => Promise<void>) => async () => {
    if (busy || guarded.current) return;
    guard();
    setDismissed(false);
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };
  const toggleFold = () => {
    // Folding takes the controls away: focus inside the strip goes to the line, not to the page.
    if (unfolded && stripRef.current?.contains(document.activeElement))
      stripRef.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    toggle();
  };
  // What a control does, on a poll or on a question (SW-10), and then the question itself.
  const name = (action: keyof typeof QUESTION_ACTIONS, poll: string) =>
    `${ask ? QUESTION_ACTIONS[action] : poll}: ${question}`;
  const button = (
    testId: string,
    label: string,
    accessibleName: string,
    action: () => Promise<void>,
    placement: string,
    look: string,
  ): ReactNode => (
    <button
      type="button"
      data-testid={testId}
      aria-label={accessibleName}
      aria-busy={busy || undefined}
      className={`${look} ${placement}`}
      onClick={run(action)}
    >
      {label}
    </button>
  );

  return (
    <section
      ref={stripRef}
      tabIndex={-1}
      data-testid={POLL_STRIP_TEST_IDS.strip}
      aria-label={`${ask ? 'Question' : 'Poll'}, ${control.phase}: ${question}`}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        // Focus left the strip for another element, or for the page (a tap on the notes): a later phase change must
        // not pull it back. A button removed under the presenter keeps the flag, as it is no longer connected.
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focusInside.current = false;
      }}
      className={`${rootClass} grid grid-cols-1 content-start rounded-xl border border-gray-800 bg-[#111827] outline-none`}
    >
      <StripLine
        testId={POLL_STRIP_TEST_IDS.fold}
        state={`${ask ? 'Question' : 'Poll'} ${control.phase}`}
        count={`${answered} ${answered === 1 ? 'answer' : 'answers'}`}
        clock={control.clock}
        stale={stale}
        open={unfolded}
        onToggle={toggleFold}
      />
      {unfolded && (
        <div className="@container grid grid-cols-1 gap-2.5 px-2.5 pb-2.5 [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:px-1.5 [@media(max-height:600px)]:pb-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              data-testid={POLL_STRIP_TEST_IDS.state}
              data-phase={control.phase}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-2 py-0.5 [@media(max-height:600px)]:py-0 text-xs font-semibold text-slate-100 data-[phase=open]:border-[#4ade80] data-[phase=open]:bg-[#4ade80]/15 data-[phase=open]:text-[#86efac] forced-colors:border-2"
            >
              {control.phase === 'open' && (
                <i aria-hidden className="size-1.5 rounded-full bg-[#4ade80]" />
              )}
              {PHASE_LABEL[control.phase]}
            </span>
            <b
              aria-hidden
              data-testid={POLL_STRIP_TEST_IDS.answered}
              className="font-mono text-lg leading-none"
            >
              {answered}
            </b>{' '}
            <span aria-hidden className="text-xs text-slate-400">
              {answered === 1 ? 'answer' : 'answers'}
            </span>
            {joined > 0 && (
              <>
                <span aria-hidden className="text-xs text-slate-400">
                  ·
                </span>
                <span data-testid={POLL_STRIP_TEST_IDS.rate} className="text-xs text-slate-400">
                  {Math.min(100, Math.round((answered / joined) * 100))}% of {joined}
                </span>
              </>
            )}
          </div>
          {/* A round with a time limit has a third button. Columns don't wrap, so where three don't fit (large text on a
            narrow phone) those buttons flow instead; the width is in rem, which follows the text size. Without a clock the
            columns stay, so Close never shares one with Open or New round. */}
          <div
            className={`grid grid-cols-3 gap-1.5${control.clock ? ' @max-[14rem]:flex @max-[14rem]:flex-wrap @max-[14rem]:*:flex-auto' : ''}`}
          >
            {control.phase === 'draft' &&
              button(
                POLL_STRIP_TEST_IDS.open,
                'Open',
                name('open', 'Open poll'),
                open,
                'col-start-3',
                PRIMARY,
              )}
            {control.phase === 'open' && (
              <>
                {button(
                  POLL_STRIP_TEST_IDS.close,
                  'Close',
                  name('close', 'Close poll'),
                  close,
                  'col-start-1',
                  STOP,
                )}
                {!control.roomSeesCounts &&
                  button(
                    POLL_STRIP_TEST_IDS.reveal,
                    'Reveal',
                    name('reveal', 'Reveal results'),
                    reveal,
                    'col-start-2',
                    PLAIN,
                  )}
                {control.clock &&
                  button(
                    PRESENTER_CLOCK_TEST_IDS.add,
                    'Add 10 seconds',
                    name('addTime', 'Add 10 seconds'),
                    addTime,
                    'col-start-3',
                    PLAIN,
                  )}
              </>
            )}
            {control.phase === 'closed' && (
              <>
                {availablePollActions(control).has('showAnswer') &&
                  button(
                    POLL_STRIP_TEST_IDS.showAnswer,
                    ask ? QUESTION_ACTIONS.showAnswer : 'Show answer',
                    name('showAnswer', 'Show answer'),
                    showAnswer,
                    'col-start-2',
                    PLAIN,
                  )}
                {button(
                  POLL_STRIP_TEST_IDS.newRound,
                  'New round',
                  name('newRound', 'New round'),
                  newRound,
                  'col-start-3',
                  PLAIN,
                )}
              </>
            )}
          </div>
        </div>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {announced}
      </span>
      {unfolded && error !== null && !dismissed && (
        <div
          ref={messageRef}
          className="mx-2.5 mb-2.5 flex items-start gap-1 rounded-xl border border-red-300/40 bg-red-950 p-2 [@media(max-height:600px)]:mx-1.5 [@media(max-height:600px)]:mb-1.5"
        >
          <p
            data-testid={POLL_STRIP_TEST_IDS.error}
            role="alert"
            className="min-w-0 flex-1 py-2.5 text-sm text-red-200"
          >
            {ask ? inQuestionWords(error) : error}
          </p>
          <button
            type="button"
            aria-label="Dismiss this message"
            className="grid size-11 shrink-0 place-items-center rounded-lg border border-white/25 text-lg leading-none text-red-100 focus-visible:outline-2 focus-visible:outline-indigo-300 forced-colors:border-2 disabled:border-dashed disabled:border-white/30 disabled:text-slate-400"
            onClick={() => {
              setDismissed(true);
              // The button is going away: focus goes to the strip, not to the page.
              stripRef.current?.focus();
            }}
          >
            <span aria-hidden>×</span>
          </button>
        </div>
      )}
    </section>
  );
}
