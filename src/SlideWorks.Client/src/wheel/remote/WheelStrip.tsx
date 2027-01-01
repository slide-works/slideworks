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

// The guard against a double tap (D15): a control that has just appeared, moved in the strip or changed what it does
// takes no press for this long. Every other one takes it at once, so several names can be tapped and then Spin.
const TAP_GUARD_MS = 500;

// A strip with nothing under its line shares a row, as useStripFold's folded one does.
const FOLDED = 'strip-fold min-w-0 grow basis-[8.5rem]';

// A tick and a command button go by data-button, the fold line and the list's button by their test id.
const controlId = (button: HTMLElement) => button.dataset.button ?? button.dataset.testid ?? '';

// Where a button stands in the strip, as laid out: scrolling the page or the list doesn't change it.
function placeIn(strip: HTMLElement, button: HTMLElement) {
  let top = 0;
  let left = 0;
  for (let e = button; e !== strip && e; e = e.offsetParent as HTMLElement) {
    top += e.offsetTop;
    left += e.offsetLeft;
  }
  return `${left},${top}`;
}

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
  const who = useRef<HTMLButtonElement>(null);
  // On a short screen the list opens below what is in view, so a tap on it would seem to do nothing. Its button comes
  // second, so where both don't fit it is the button that stays in view.
  useEffect(() => {
    if (!listOpen) return;
    list.current?.scrollIntoView({ block: 'nearest' });
    who.current?.scrollIntoView({ block: 'nearest' });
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

  // What each control does, by its id. Spin does nothing while the wheel turns, so its landing is a change too. Keep
  // and Take off name a person, and so does a tick.
  const commands = new Map<string, string>([
    [IDS.fold, view.key],
    [IDS.who, view.key],
  ]);
  for (const { label, enabled, ...request } of shown)
    commands.set(
      request.command,
      `${wheelButtonId(request)} ${request.command === 'spin' ? spinning : label}`,
    );
  for (const { index, press } of ticks)
    if (press) commands.set(`tick-${index}`, `${wheelButtonId(press)} ${entries[index]}`);

  // Each control's place and command at the last render, and the timer of each one still held. No clock is read.
  const seen = useRef<Map<string, string> | null>(null);
  const held = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const opened = useRef('');
  // A layout effect, so no tap can land between a new control and its guard.
  useLayoutEffect(() => {
    // The speaker's own opening of the strip or the list puts nothing under a finger that wasn't asked for.
    const asked = opened.current !== `${open} ${listOpen}`;
    opened.current = `${open} ${listOpen}`;
    const now = new Map<string, string>();
    for (const button of root.current?.querySelectorAll('button') ?? []) {
      const id = controlId(button);
      const is = `${placeIn(root.current!, button)} ${commands.get(id)}`;
      now.set(id, is);
      if (!seen.current || asked || seen.current.get(id) === is) continue;
      clearTimeout(held.current.get(id));
      held.current.set(
        id,
        setTimeout(() => held.current.delete(id), TAP_GUARD_MS),
      );
    }
    seen.current = now;
  });
  useEffect(() => {
    const timers = held.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  if (!wheel) return null;

  // Without control there is nothing under the line, so it mustn't look open.
  const expanded = open && shown.length > 0;

  const toggleFold = () => {
    // Folding takes the controls away: focus inside the strip goes to the line, not to the page.
    if (open && root.current?.contains(document.activeElement))
      root.current.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    toggle();
  };

  const press = (request: WheelRequest) => {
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
      onClickCapture={(event) => {
        const button = (event.target as HTMLElement).closest('button');
        if (button && held.current.has(controlId(button))) event.stopPropagation();
      }}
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
      className={`wheel-strip ${expanded ? rootClass : FOLDED} relative grid grid-cols-1 content-start rounded-xl border border-gray-800 bg-[#111827]`}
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
            ref={who}
            type="button"
            data-testid={IDS.who}
            aria-expanded={listOpen}
            className="flex min-h-11 w-full items-center gap-1.5 rounded-[9px] px-1 text-left text-xs leading-tight font-semibold text-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-300"
            onClick={() => setListOpen(!listOpen)}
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
            <div ref={list} data-testid={IDS.ticks} className="max-h-[40dvh] overflow-y-auto p-0.5">
              <WheelTicks ticks={ticks} busy={busy} onPress={press} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
