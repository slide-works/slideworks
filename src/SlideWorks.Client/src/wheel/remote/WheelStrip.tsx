import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { OFF_LOOK, StripFoldButton, useStripFold } from '../../remote/speaker/StripFold';
import { ignoreHeldPress } from '../presenter/ignoreHeldPress';
import { useWheelCommands, wheelButtonId } from '../presenter/useWheelCommands';
import { WheelTicks } from '../presenter/WheelTicks';
import { wheelView, type WheelButton } from '../presenterView';
import type { Wheel, WheelCommand, WheelRequest } from '../types';
import { useSpin } from '../useSpin';
import { WHEEL_STRIP_TEST_IDS as IDS } from './testIds';

type Props = {
  // Null when the slide on screen isn't a wheel.
  wheel: Wheel | null;
  // The entries of the slide on screen, in list order, for the ticks.
  entries: readonly string[];
  // False while the connection is down or another phone has control: nothing is sent.
  connected: boolean;
  // Another phone has control: the line, and no buttons.
  readOnly: boolean;
  // The speaker pressed a button: what the page said about an earlier press is over.
  onPress(): void;
  setWheel(command: WheelCommand, key: string, index?: number): Promise<void>;
};

const BUTTON =
  'min-h-11 max-w-full min-w-[40%] grow basis-auto rounded-[9px] border px-2 py-1 text-center text-xs leading-tight font-semibold wrap-break-word focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-disabled:opacity-50 aria-busy:opacity-60 forced-colors:border-2 ' +
  OFF_LOOK;
const PLAIN = `${BUTTON} border-white/10 bg-white/10 text-slate-100`;
const PRIMARY = `${BUTTON} border-transparent bg-[#3b5bdb] text-white`;

// The countdown strip's guard against a double tap: when the buttons or the ticks change, one may have appeared where
// another was a moment ago, so none takes a press for this long. While they stay the same nothing is held back.
const TAP_GUARD_MS = 500;

// The wheel's strip on the presenter's phone remote (SW-623 C9). It folds to one line; open, it has the presenter
// panel's buttons and, behind "Who is on the wheel", its ticks (D15). It is always mounted, so presses keep their order while the strip comes and goes.
export function WheelStrip({ wheel, entries, connected, readOnly, onPress, setWheel }: Props) {
  const { spinning } = useSpin(wheel);
  const view = wheelView({ wheel, entries, spinning, connected });
  const { busy, send } = useWheelCommands(setWheel, connected);
  const { open, toggle, rootClass } = useStripFold({ forceOpen: false });
  const shown = wheel && !readOnly ? view.buttons : [];
  const ticks = wheel && !readOnly ? view.ticks : [];
  const [listOpen, setListOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  // On a short screen the list opens below what is in view, so a tap on it would seem to do nothing.
  useEffect(() => {
    if (listOpen) list.current?.scrollIntoView({ block: 'nearest' });
  }, [listOpen]);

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
  // A tick's words say where it stands, and a changed word moves the ticks after it.
  const signature = JSON.stringify([
    shown.map((b) => `${b.command}:${b.key}`),
    ticks.map((tick) => tick.label),
  ]);
  const lastSignature = useRef(signature);
  // A layout effect, so no tap can land between the new buttons and the guard.
  useLayoutEffect(() => {
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    guarded.current = true;
    if (guardTimer.current !== null) clearTimeout(guardTimer.current);
    guardTimer.current = setTimeout(() => {
      guarded.current = false;
    }, TAP_GUARD_MS);
  }, [signature]);
  useEffect(
    () => () => {
      if (guardTimer.current !== null) clearTimeout(guardTimer.current);
    },
    [],
  );

  if (!wheel) return null;

  // Without control there is nothing under the line, so it mustn't look open.
  const expanded = open && shown.length > 0;

  const toggleFold = () => {
    if (guarded.current) return;
    // Folding takes the controls away: focus inside the strip goes to the line, not to the page.
    if (open && root.current?.contains(document.activeElement))
      root.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    toggle();
  };

  const press = (request: WheelRequest) => {
    if (guarded.current) return;
    onPress();
    send(request);
  };

  const button = ({ label, enabled, ...request }: WheelButton) => {
    const { command } = request;
    return (
      <button
        key={command}
        type="button"
        data-testid={IDS[command as keyof typeof IDS]}
        data-button={command}
        aria-disabled={!enabled || undefined}
        aria-busy={busy.includes(wheelButtonId(request)) || undefined}
        className={command === 'spin' ? PRIMARY : PLAIN}
        onClick={() => {
          if (enabled) press(request);
        }}
      >
        {label}
      </button>
    );
  };

  return (
    <section
      ref={root}
      data-testid={IDS.strip}
      aria-label="Wheel"
      onKeyDown={ignoreHeldPress}
      onFocus={(event) => {
        focused.current = (event.target as HTMLElement).dataset.button ?? null;
      }}
      onBlur={(event) => {
        // Focus left for another element, or for the page. A button removed with focus keeps the note of it.
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focused.current = null;
      }}
      className={`wheel-strip ${rootClass} grid grid-cols-1 content-start rounded-xl border border-gray-800 bg-[#111827]`}
    >
      <StripFoldButton testId={IDS.fold} label={view.strip} open={expanded} onToggle={toggleFold}>
        {view.strip}
      </StripFoldButton>
      {expanded && (
        <div className="grid gap-1.5 px-2.5 pb-2.5 [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:px-1.5 [@media(max-height:600px)]:pb-1.5">
          {/* Two to a row; one alone, or the third, takes the whole row. */}
          <div className="flex flex-wrap gap-1.5 [@media(max-height:600px)]:gap-1">
            {shown.map(button)}
          </div>
          <button
            type="button"
            data-testid={IDS.who}
            aria-expanded={listOpen}
            className="flex min-h-11 w-full items-center gap-1.5 rounded-[9px] px-1 text-left text-xs leading-tight font-semibold text-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-300"
            onClick={() => {
              if (!guarded.current) setListOpen(!listOpen);
            }}
          >
            <span className="min-w-0 flex-1 wrap-break-word">Who is on the wheel</span>
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              className={`size-3.5 shrink-0 text-slate-400 ${listOpen ? 'rotate-180' : ''}`}
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {listOpen && (
            // A long list scrolls here, so the notes under the strip stay within reach.
            <div
              ref={list}
              data-testid={IDS.ticks}
              className="max-h-[40dvh] overflow-y-auto overscroll-contain p-0.5"
            >
              <WheelTicks ticks={ticks} busy={busy} onPress={press} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
