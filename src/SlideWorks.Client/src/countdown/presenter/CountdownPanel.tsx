import { useLayoutEffect, useRef } from 'react';
import type { PresenterButton, PresenterView } from '../presenterView';
import type { CountdownPhase, CountdownRequest } from '../types';
import { COUNTDOWN_PANEL_TEST_IDS as IDS } from './testIds';
import { buttonOf } from './useCountdownCommands';

type Props = {
  view: PresenterView;
  // The phase of the countdown that is counting, for the chip's colour; a view of one not started says Ready.
  phase?: CountdownPhase;
  // False while the connection is down: every button is off and the time goes on.
  connected: boolean;
  busy: readonly string[];
  error: string;
  // Whether C does anything now (countdownKey): the hint is drawn only then.
  keyC: boolean;
  onCommand(request: CountdownRequest): void;
};

// The colour is never the only sign: the chip says the phase in words.
const TONES: Readonly<Record<CountdownPhase, string>> = {
  ready: 'bg-white/5',
  running: 'bg-[#4ade80]/15 text-[#86efac]',
  paused: 'bg-white/10 text-[#cbd5e1]',
  last: 'bg-[#b4580b]/25 text-[#fdba74]',
  up: 'bg-[#b91c1c] text-white',
};

const BUTTON =
  'min-h-9 cursor-pointer rounded-md px-3 py-1.5 font-semibold pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-[#93a8ff] aria-disabled:cursor-default aria-disabled:opacity-50 aria-busy:cursor-progress aria-busy:opacity-70';
const PLAIN = 'bg-white/10 text-[#e2e8f0] hover:bg-white/15';
// Start and Resume are the brightest thing in the panel.
const GO = 'bg-[#2f5bea] text-white hover:bg-[#3d68f0]';

// The presenter window's countdown panel (SW-614 C6). What it says and which buttons it has come from presenterView.
export function CountdownPanel({ view, phase, connected, busy, error, keyC, onCommand }: Props) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Which button had focus last, while focus is in the panel: a button that goes takes focus with it.
  const focused = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (focused.current === null || document.activeElement !== document.body) return;
    const buttons = [...root.current!.querySelectorAll<HTMLButtonElement>('button[data-button]')];
    const next = buttons.find((button) => button.dataset.button === focused.current) ?? buttons[0];
    (next ?? heading.current)?.focus({ preventScroll: true });
  });

  const tone = phase ?? 'ready';

  const button = ({ command, key, label, enabled }: PresenterButton, primary = false) => {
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
        aria-keyshortcuts={slot === 'toggle' ? 'C' : undefined}
        className={`${BUTTON} ${primary ? GO : PLAIN}`}
        onClick={() => {
          if (!off) onCommand({ command, key });
        }}
      >
        {label}
      </button>
    );
  };

  return (
    <section
      ref={root}
      data-testid={IDS.panel}
      aria-label="Countdown"
      tabIndex={-1}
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
      className="grid min-w-0 content-start gap-2 outline-none"
    >
      <h2
        ref={heading}
        data-testid={IDS.heading}
        tabIndex={-1}
        className="text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase"
      >
        Countdown
      </h2>
      <div className="grid gap-2 rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span aria-live="polite">
            <span
              data-testid={IDS.chip}
              data-phase={tone}
              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] uppercase forced-colors:border forced-colors:border-[CanvasText] ${TONES[tone]}`}
            >
              {view.chip}
            </span>
          </span>
          <span
            data-testid={IDS.right}
            className="ml-auto min-w-0 text-xs wrap-anywhere text-[#94a3b8]"
          >
            {view.right}
          </span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span data-testid={IDS.time} className="text-4xl font-bold tabular-nums">
            {view.time}
          </span>
          <span data-testid={IDS.under} className="text-xs text-[#94a3b8]">
            {view.under}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {view.buttons.map((b) => button(b, b.command === 'start'))}
        </div>
        {error !== '' && (
          <p
            data-testid={IDS.error}
            role="alert"
            className="rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
          >
            {error}
          </p>
        )}
        {keyC && (
          <p data-testid={IDS.keys} className="text-[11px] text-[#94a3b8] pointer-coarse:hidden">
            <kbd className="rounded border border-[#334155] px-1 font-mono">C</kbd> start or pause
          </p>
        )}
        {view.note && (
          <p data-testid={IDS.note} className="text-xs text-[#94a3b8]">
            {view.note}
          </p>
        )}
        {view.waiting && (
          <div className="grid justify-items-start gap-2 border-t border-[#1f2937] pt-2">
            <p data-testid={IDS.waiting} className="text-xs text-[#94a3b8]">
              {view.waiting.line}
            </p>
            {button(view.waiting.button)}
          </div>
        )}
        {/* Last, so it moves no button when it comes or goes. */}
        {view.sound && (
          <p data-testid={IDS.sound} role="status" className="text-xs text-[#fdba74]">
            {view.sound}
          </p>
        )}
      </div>
    </section>
  );
}
