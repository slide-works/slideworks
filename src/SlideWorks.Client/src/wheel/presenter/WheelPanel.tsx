import { useLayoutEffect, useRef } from 'react';
import type { WheelButton, WheelView } from '../presenterView';
import type { WheelRequest } from '../types';
import { ignoreHeldPress } from './ignoreHeldPress';
import { WHEEL_PANEL_TEST_IDS as IDS } from './testIds';
import { wheelButtonId } from './useWheelCommands';
import { WheelTicks } from './WheelTicks';

type Props = {
  view: WheelView;
  busy: readonly string[];
  error: string;
  onCommand(request: WheelRequest): void;
};

// The colour is never the only sign: the chip says the state in words.
const TONES: Readonly<Record<string, string>> = {
  Spinning: 'bg-[#2f5bea]/30 text-[#a5b8ff]',
  Landed: 'bg-[#4ade80]/15 text-[#86efac]',
};

const BUTTON =
  'min-h-9 max-w-full cursor-pointer rounded-md px-3 py-1.5 font-semibold wrap-anywhere pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-[#93a8ff] aria-disabled:cursor-default aria-disabled:opacity-50 aria-busy:cursor-progress aria-busy:opacity-70';
const PLAIN = 'bg-white/10 text-[#e2e8f0] hover:bg-white/15';
// Spin is the brightest thing in the panel.
const GO = 'bg-[#2f5bea] text-white hover:bg-[#3d68f0]';

// The presenter window's wheel panel (SW-623 C9). What it says and which buttons and ticks it has come from wheelView.
export function WheelPanel({ view, busy, error, onCommand }: Props) {
  const root = useRef<HTMLElement>(null);
  // Which button had focus last, while focus is in the panel: a button that goes takes focus with it.
  const focused = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (focused.current === null || document.activeElement !== document.body) return;
    const buttons = [...root.current!.querySelectorAll<HTMLButtonElement>('button[data-button]')];
    // The same button, else Spin, else, while Spin is off, the panel.
    const next =
      buttons.find((button) => button.dataset.button === focused.current) ??
      buttons.find(
        (button) => button.dataset.button === 'spin' && !button.hasAttribute('aria-disabled'),
      );
    (next ?? root.current!).focus({ preventScroll: true });
  });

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
        aria-keyshortcuts={command === 'spin' ? 'W' : undefined}
        className={`${BUTTON} ${command === 'spin' ? GO : PLAIN}`}
        onClick={() => {
          if (enabled) onCommand(request);
        }}
      >
        {label}
      </button>
    );
  };

  // The note names the key first when it is about the key.
  const afterKey = view.note.startsWith('W ') ? view.note.slice(1) : null;

  return (
    <section
      ref={root}
      data-testid={IDS.panel}
      aria-label="Wheel"
      tabIndex={-1}
      onKeyDown={ignoreHeldPress}
      onFocus={(event) => {
        focused.current = (event.target as HTMLElement).dataset.button ?? '';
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
      className="grid min-w-0 content-start gap-2 outline-none focus-visible:outline-2 focus-visible:outline-[#93a8ff]"
    >
      <h2
        data-testid={IDS.heading}
        className="text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase"
      >
        Wheel
      </h2>
      <div className="grid gap-2.5 rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-3">
        {/* The chip and the big line are read out, so a screen reader hears who was picked; the count isn't. The grids
            keep it on the chip's line all the same. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5">
          <div
            aria-live="polite"
            className="col-span-2 col-start-1 row-span-2 row-start-1 grid grid-cols-subgrid grid-rows-subgrid items-center"
          >
            <span className="col-start-1 row-start-1">
              <span
                data-testid={IDS.chip}
                className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] uppercase forced-colors:border forced-colors:border-[CanvasText] ${TONES[view.chip] ?? 'bg-white/5'}`}
              >
                {view.chip}
              </span>
            </span>
            <p
              data-testid={IDS.big}
              className="col-span-2 row-start-2 min-w-0 text-3xl font-bold wrap-anywhere"
            >
              {view.big}
            </p>
          </div>
          <span
            data-testid={IDS.count}
            className="col-start-2 row-start-1 min-w-0 justify-self-end text-right text-xs wrap-anywhere text-[#94a3b8]"
          >
            {view.count}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">{view.buttons.map(button)}</div>
        {error !== '' && (
          <p
            data-testid={IDS.error}
            role="alert"
            className="rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
          >
            {error}
          </p>
        )}
        <WheelTicks ticks={view.ticks} busy={busy} onPress={onCommand} />
        <p
          data-testid={IDS.note}
          className="border-t border-[#1f2937] pt-2 text-[11px] wrap-anywhere text-[#94a3b8]"
        >
          {afterKey === null ? (
            view.note
          ) : (
            <>
              <kbd className="rounded border border-[#334155] px-1 font-mono">W</kbd>
              {afterKey}
            </>
          )}
        </p>
      </div>
    </section>
  );
}
