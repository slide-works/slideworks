import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { OFF_LOOK, StripFoldButton, useStripFold } from '../../remote/speaker/StripFold';
import { useCountdownPhase } from '../phase';
import { buttonOf, useCountdownCommands } from '../presenter/useCountdownCommands';
import { presenterView, type PresenterButton, type PresenterInput } from '../presenterView';
import type { CountdownCommand } from '../types';
import { stripLine } from './stripLine';
import { COUNTDOWN_STRIP_TEST_IDS as IDS } from './testIds';

type Props = Pick<PresenterInput, 'countdown' | 'slides' | 'slide'> & {
  // False while the connection is down or another phone has control: nothing is sent and the time goes on.
  connected: boolean;
  // The speaker pressed a button: what the page said about an earlier press is over.
  onPress(): void;
  setCountdown(command: CountdownCommand, key: string): Promise<void>;
};

const BUTTON =
  'grid min-h-12 min-w-11 place-items-center [@media(max-height:600px)]:min-h-11 rounded-[9px] border px-1 text-center text-xs leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-disabled:opacity-50 aria-busy:opacity-60 forced-colors:border-2 ' +
  OFF_LOOK;
const PLAIN = `${BUTTON} border-white/10 bg-white/10 text-slate-100`;
const PRIMARY = `${BUTTON} border-transparent bg-[#3b5bdb] text-white`;

// PollStrip's guard against a double tap: when the buttons change, one may have appeared where another was a moment
// ago, so none takes a press for this long. While they stay the same nothing is held back.
const TAP_GUARD_MS = 500;

// The countdown strip on the presenter's phone remote (SW-614 C6). It folds to one line with the state and the time;
// open, it has the presenter panel's buttons. Nothing, and no space, where the panel would not be drawn. It is always
// mounted, so presses keep their order while the strip comes and goes.
export function CountdownStrip({
  countdown,
  slides,
  slide,
  connected,
  onPress,
  setCountdown,
}: Props) {
  const time = useCountdownPhase(countdown);
  const view = presenterView({
    countdown,
    phase: time?.phase,
    leftMs: time?.leftMs,
    slides,
    slide,
  });
  // A failure opens the strip once, when it arrives: not again each time its slide comes back.
  const [failures, setFailures] = useState(0);
  const [seenFailures, setSeenFailures] = useState(0);
  if (failures !== seenFailures) setSeenFailures(failures);
  const counted = useCallback(
    (command: CountdownCommand, key: string) =>
      setCountdown(command, key).catch((error: unknown) => {
        setFailures((n) => n + 1);
        throw error;
      }),
    [setCountdown],
  );
  const { busy, errorFor, send } = useCountdownCommands(counted, connected);
  const { open, toggle, rootClass } = useStripFold({
    forceOpen: failures !== seenFailures && errorFor(view) !== '',
  });

  const root = useRef<HTMLElement>(null);
  // Which button had focus last, while focus is in the strip: a button that goes takes focus with it.
  const focused = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (focused.current === null || document.activeElement !== document.body || !root.current)
      return;
    const buttons = [...root.current.querySelectorAll<HTMLButtonElement>('button[data-button]')];
    const next = buttons.find((b) => b.dataset.button === focused.current) ?? buttons[0];
    next?.focus({ preventScroll: true });
  });

  // Presses are ignored while this is true; a timer ends it, so no clock is read.
  const guarded = useRef(false);
  const guardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buttons = view
    ? [...view.buttons, ...(view.waiting ? [view.waiting.button] : [])]
        .map((b) => `${b.command}:${b.key}`)
        .join()
    : '';
  const lastButtons = useRef(buttons);
  // A layout effect, so no tap can land between the new buttons and the guard.
  useLayoutEffect(() => {
    if (lastButtons.current === buttons) return;
    lastButtons.current = buttons;
    guarded.current = true;
    if (guardTimer.current !== null) clearTimeout(guardTimer.current);
    guardTimer.current = setTimeout(() => {
      guarded.current = false;
    }, TAP_GUARD_MS);
  }, [buttons]);
  useEffect(
    () => () => {
      if (guardTimer.current !== null) clearTimeout(guardTimer.current);
    },
    [],
  );

  // A view of the slide's own timer, not started yet, has another key than any countdown there is.
  const key = view?.buttons[0].key;
  const counting = countdown != null && countdown.key === key;
  const line = view
    ? stripLine(
        counting ? time!.phase : 'ready',
        counting ? time!.leftMs : slides.find((s) => s.timer?.key === key)!.timer!.limitMs,
      )
    : null;

  // Read aloud, the fold button says the time as it was at the last change or whole minute, not a new one every second
  // while the speaker is somewhere else. Focused, it keeps up. A time that stands still is said as it is.
  const [foldFocused, setFoldFocused] = useState(false);
  const moment =
    time?.phase === 'running' || time?.phase === 'last'
      ? `${countdown?.limitMs}:${time.phase}:${key}:${Math.ceil(time.seconds / 60)}`
      : (line?.spoken ?? '');
  const [heard, setHeard] = useState({ moment, spoken: line?.spoken ?? '' });
  if (line && heard.moment !== moment) setHeard({ moment, spoken: line.spoken });

  if (!view || !line) return null;

  // A big screen that can't play the chime never opens the strip, which would take the notes: the folded line is
  // marked instead, and the sentence is in the open strip (C6).
  const muted = !open && view.sound !== undefined;
  const said = foldFocused ? line.spoken : heard.spoken;

  const toggleFold = () => {
    if (guarded.current) return;
    // Folding takes the controls away: focus inside the strip goes to the line, not to the page.
    if (open && root.current?.contains(document.activeElement))
      root.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    toggle();
  };

  const button = ({ command, key: slideKey, label, enabled }: PresenterButton, look = PLAIN) => {
    const slot = buttonOf(command);
    const off = !connected || !enabled;
    return (
      <button
        key={slot}
        type="button"
        data-testid={IDS[command]}
        data-button={slot}
        aria-disabled={off || undefined}
        aria-busy={busy.includes(slot) || undefined}
        className={look}
        onClick={() => {
          if (off || guarded.current) return;
          onPress();
          send({ command, key: slideKey });
        }}
      >
        {label}
      </button>
    );
  };

  return (
    <section
      ref={root}
      tabIndex={-1}
      data-testid={IDS.strip}
      aria-label="Countdown"
      onFocus={(event) => {
        focused.current = (event.target as HTMLElement).dataset.button ?? null;
        setFoldFocused((event.target as HTMLElement).hasAttribute('aria-expanded'));
      }}
      onBlur={(event) => {
        setFoldFocused(false);
        if (line.spoken !== heard.spoken) setHeard({ moment, spoken: line.spoken });
        // Focus left for another element, or for the page. A button removed with focus keeps the note of it.
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focused.current = null;
      }}
      // SpeakerPage's rule for short screens looks for this class.
      className={`countdown-strip ${rootClass} grid grid-cols-1 content-start rounded-xl border border-gray-800 bg-[#111827] outline-none`}
    >
      <StripFoldButton
        testId={IDS.fold}
        label={muted ? `${said}, chime blocked` : said}
        open={open}
        onToggle={toggleFold}
      >
        {muted ? (
          // Beside the arrow, and no higher than the line, so the strip takes no more room.
          <span className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1">{line.text}</span>
            {/* A crossed-out speaker: the shape says it, not only the colour. */}
            <svg
              data-testid={IDS.soundMark}
              aria-hidden
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              className="size-3.5 shrink-0 text-amber-300"
            >
              <path d="M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6" />
            </svg>
          </span>
        ) : (
          line.text
        )}
      </StripFoldButton>
      {open && (
        <div className="@container grid grid-cols-1 gap-2 px-2.5 pb-2.5 [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:px-1.5 [@media(max-height:600px)]:pb-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              data-testid={IDS.time}
              className="text-4xl leading-none font-bold tabular-nums [@media(max-height:600px)]:text-2xl"
            >
              {view.time}
            </span>
            <span data-testid={IDS.under} className="text-xs text-slate-400">
              {view.under}
            </span>
            <span
              data-testid={IDS.chip}
              className="rounded-full border border-white/25 px-2 text-xs font-semibold forced-colors:border-2"
            >
              {view.chip}
            </span>
            <span data-testid={IDS.right} className="min-w-0 text-xs wrap-anywhere text-slate-400">
              {view.right}
            </span>
          </div>
          {/* Four columns, which flow instead where they don't fit (large text on a narrow phone). */}
          <div className="grid grid-cols-4 gap-1.5 @max-[14rem]:flex @max-[14rem]:flex-wrap @max-[14rem]:*:flex-auto">
            {view.buttons.map((b) => button(b, b.command === 'start' ? PRIMARY : PLAIN))}
          </div>
          {view.note && (
            <p data-testid={IDS.note} className="m-0 text-xs text-slate-400">
              {view.note}
            </p>
          )}
          {view.waiting && (
            <div className="grid gap-1.5 border-t border-white/10 pt-2 [@media(max-height:600px)]:pt-1">
              <p data-testid={IDS.waiting} className="m-0 text-xs text-slate-400">
                {view.waiting.line}
              </p>
              {button(view.waiting.button)}
            </div>
          )}
          {/* Last, so it moves no button when it comes or goes. */}
          {view.sound && (
            <p data-testid={IDS.sound} role="status" className="m-0 text-xs text-amber-300">
              {view.sound}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
