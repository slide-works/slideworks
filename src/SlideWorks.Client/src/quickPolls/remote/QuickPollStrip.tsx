import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCalmAnnouncement } from '../../polls/guest/useCalmAnnouncement';
import { OFF_LOOK, useStripFold } from '../../remote/speaker/StripFold';
import { StripLine } from '../../remote/speaker/StripLine';
import { presetName } from '../presenter/presets';
import { QuickEntries } from '../presenter/QuickEntries';
import { QuickPollSaveForm } from '../presenter/QuickPollSaveForm';
import { QUICK_PANEL_TEST_IDS as FORM } from '../presenter/testIds';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { useQuickPoll, type QuickPollValue } from '../useQuickPoll';
import { leadingResult } from './leadingResult';
import { QUICK_STRIP_TEST_IDS as IDS } from './testIds';

const BUTTON =
  'grid min-h-12 min-w-11 place-items-center [@media(max-height:760px)]:min-h-11 rounded-[9px] border px-1 text-center text-xs leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-busy:opacity-60 forced-colors:border-2 ' +
  OFF_LOOK;
const PLAIN = `${BUTTON} border-white/10 bg-white/10 text-slate-100 active:bg-white/25`;
const PRIMARY = `${BUTTON} border-transparent bg-[#3b5bdb] text-white active:bg-[#2c44ad]`;
const STOP = `${BUTTON} border-red-300/40 bg-red-600/25 text-red-200 active:bg-red-600/50`;

// How long taps are ignored after a tap, or after the poll appears or changes under the thumb, or the save form gives
// way to the buttons: the second tap of a double tap must not press what has just been drawn there. A change of size
// moves nothing, so after it only the size button ignores them.
const TAP_GUARD_MS = 500;
// From this height the open strip and the notes both fit, so it starts open. In rem, so large text asks for more. On a
// shorter screen, or beside another strip, it starts folded.
const ROOM_FOR_OPEN = '(min-height: 43.75rem)';
const startsOpen = () => window.matchMedia(ROOM_FOR_OPEN).matches;

// The phone remote's quick poll strip (SW-619 C7), in the poll strip's place while useQuickPoll has one. It sits
// in the strips' row, which is disabled while another phone has control. A failed call's message is the page's, over
// Next, where it is on screen however far the strips are scrolled; while the save form is open it is the strip's, by the
// field, and `onSaveForm` tells the page to leave it to the strip.
export function QuickPollStrip({ deckId, onSaveForm }: StripProps) {
  const { control, open } = useQuickPoll(deckId);
  const current = control ?? open;
  if (current === null) return null;
  return <Strip deckId={deckId} onSaveForm={onSaveForm} current={current} />;
}

type StripProps = { deckId: string; onSaveForm(open: boolean): void };

type Current = NonNullable<QuickPollValue['control'] | QuickPollValue['open']>;

function Strip({ deckId, onSaveForm, current }: StripProps & { current: Current }) {
  const quickPoll = useQuickPoll(deckId);
  const { busy, control, open: words } = quickPoll;
  const { phase, quick, number } = current;
  const question = current.question!;
  const answered = control === null ? words!.guests : control.answered;
  const hidden = control !== null && !control.roomSeesCounts;
  const [roomy] = useState(startsOpen);
  const { open, toggle, rootClass } = useStripFold({ forceOpen: false, kept: roomy });
  const root = useRef<HTMLElement>(null);
  // Whether focus was last inside the strip, to tell a button that went away from focus put elsewhere.
  const focusInside = useRef(false);
  // The round Save as slide is asking a question for, so a new round drops the field.
  const [askingFor, setAskingFor] = useState<string | null>(null);
  const round = `${quick.id}:${number}`;
  const saveable = phase === 'closed' && quick.saved === 'none';
  const asking = saveable && askingFor === round;

  // Another strip, there already or arriving before this one is used, folds it: the notes keep their lines.
  const used = useRef(false);
  const fold = useRef({ open, toggle });
  useLayoutEffect(() => {
    fold.current = { open, toggle };
  });
  useLayoutEffect(() => {
    const row = root.current!.parentElement!;
    const makeRoom = () => {
      const crowded = row.querySelector(':scope > .strip-fold ~ .strip-fold') !== null;
      if (crowded && !used.current && fold.current.open) fold.current.toggle();
    };
    makeRoom();
    const watch = new MutationObserver(makeRoom);
    watch.observe(row, { childList: true });
    return () => watch.disconnect();
  }, []);

  const formOpen = open && asking;
  useLayoutEffect(() => {
    onSaveForm(formOpen);
    return () => onSaveForm(false);
  }, [formOpen, onSaveForm]);
  // Why a save failed comes to the top of what can be seen, with the field under it, which keeps the focus: the keyboard
  // is over the foot of the screen.
  const formError = formOpen ? quickPoll.error : null;
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (formError === null) return;
    root
      .current!.querySelector<HTMLElement>(`[data-testid="${FORM.saveQuestion}"]`)!
      .focus({ preventScroll: true });
    message.current!.scrollIntoView({ block: 'start' });
  }, [formError]);

  // The buttons that ignore taps: all of them, or one by its id. A time, not a clock: a timer ends it.
  const guarded = useRef<string | null>(null);
  const guardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const guard = (only = 'all') => {
    guarded.current = only;
    clearTimeout(guardTimer.current);
    guardTimer.current = setTimeout(() => (guarded.current = null), TAP_GUARD_MS);
  };
  useEffect(() => {
    guard();
    return () => clearTimeout(guardTimer.current);
    // guard only touches refs
  }, [round, phase, asking]);

  // A button that went, pressed or taken by another screen, leaves focus on the strip and not on the page.
  useEffect(() => {
    if (focusInside.current && document.activeElement === document.body) root.current?.focus();
  });

  const count = `${answered} ${answered === 1 ? 'answer' : 'answers'}`;
  const announced = useCalmAnnouncement(count);
  const result = control === null ? null : leadingResult(control);

  const button = (testId: string, label: string, look: string, act: () => unknown) => (
    <button
      // Its own element, so Close never turns into Back under a finger.
      key={testId}
      type="button"
      data-testid={testId}
      aria-busy={busy || undefined}
      className={look}
      onClick={() => {
        if (busy || guarded.current === 'all' || guarded.current === testId) return;
        guard(testId === IDS.size ? testId : undefined);
        void act();
      }}
    >
      {label}
    </button>
  );

  return (
    <section
      ref={root}
      tabIndex={-1}
      data-testid={QUICK_POLL_TEST_IDS.strip}
      aria-label={`Quick poll, ${phase}: ${question || presetName(quick.preset)}`}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        // Focus left for another element, or for the page. A button removed with focus keeps the flag.
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focusInside.current = false;
      }}
      // From the finger going down, so another strip arriving can't fold this one under it. A key only clicks.
      onPointerDownCapture={() => {
        used.current = true;
      }}
      onClickCapture={() => {
        used.current = true;
      }}
      // A held Enter presses once.
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
      className={`${rootClass} grid grid-cols-1 content-start rounded-xl border border-gray-800 bg-[#111827] outline-none`}
    >
      <StripLine
        testId={IDS.fold}
        state={`Quick poll ${phase}`}
        count={count}
        clock={null}
        stale={false}
        open={open}
        onToggle={toggle}
      />
      {open && (
        <div className="@container grid grid-cols-1 gap-2 px-2.5 pb-2.5 [@media(max-height:760px)]:gap-1 [@media(max-height:760px)]:px-1.5 [@media(max-height:760px)]:pb-1.5">
          {result !== null && (
            <p data-testid={IDS.result} className="flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="line-clamp-2 min-w-0 wrap-anywhere text-slate-100">
                {result.words}
              </span>
              {result.figure && <b className="tabular-nums">{result.figure}</b>}
              {hidden && <span className="text-slate-400">· hidden from the room</span>}
            </p>
          )}
          {asking ? (
            <div className="grid gap-2">
              {formError !== null && (
                <p
                  ref={message}
                  data-testid={IDS.saveError}
                  role="alert"
                  className="rounded-lg border border-red-300/40 bg-red-950 px-3 py-2 text-sm text-red-200"
                >
                  {formError}
                </p>
              )}
              <QuickPollSaveForm
                busy={busy}
                onSave={(text) => void quickPoll.save(text)}
                // Read there, so closing doesn't say it again.
                onCancel={() => {
                  quickPoll.clearError();
                  setAskingFor(null);
                }}
              />
            </div>
          ) : (
            // Three columns, as drawn; where the words don't fit them (large text) the buttons flow instead.
            <div className="grid grid-cols-3 gap-1.5 @max-[14rem]:flex @max-[14rem]:flex-wrap @max-[14rem]:*:flex-auto">
              {phase === 'open' ? (
                <>
                  {button(IDS.close, 'Close', STOP, quickPoll.close)}
                  {button(IDS.size, quick.small ? 'Show it big' : 'Make it small', PLAIN, () =>
                    quickPoll.size(!quick.small),
                  )}
                  {hidden && button(IDS.reveal, 'Reveal', PLAIN, quickPoll.reveal)}
                </>
              ) : (
                <>
                  {button(IDS.back, 'Back to the slide', PRIMARY, quickPoll.back)}
                  {button(IDS.newRound, 'New round', PLAIN, quickPoll.round)}
                  {saveable ? (
                    button(IDS.save, 'Save as slide', PLAIN, () => {
                      if (question !== '') return quickPoll.save();
                      // What failed before the form opened is not about anything in it.
                      quickPoll.clearError();
                      setAskingFor(round);
                    })
                  ) : (
                    <span
                      data-testid={IDS.saved}
                      className="grid min-h-11 place-items-center px-1 text-center text-xs leading-tight font-semibold text-slate-400"
                    >
                      {quick.saved === 'waiting' ? 'Saved for later' : 'Saved as a slide'}
                    </span>
                  )}
                </>
              )}
            </div>
          )}
          {/* Under the buttons, so that a long list never pushes Close out of sight. */}
          {words !== null && (
            <QuickEntries
              key={round}
              entries={words.entries}
              kind={words.kind}
              testIds={IDS}
              hide={quickPoll.hide}
              restore={quickPoll.restore}
              // As the strip appears or changes, a tap aimed elsewhere must not hide anything.
              ignore={() => guarded.current === 'all'}
              // A few rows: Previous and Next stay close under a long list.
              listClass="max-h-[min(11rem,28dvh)] min-h-12 gap-1 overflow-y-auto overscroll-contain"
              rowClass="text-sm"
              buttonClass={`${PLAIN} min-h-11`}
            />
          )}
        </div>
      )}
      <span role="status" className="sr-only">
        {announced}
      </span>
      {/* There before it has words, so they are read when they arrive. */}
      <span role="status" className="sr-only">
        {quick.saved === 'waiting' ? 'Saved for later' : ''}
      </span>
    </section>
  );
}
