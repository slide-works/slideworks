import { isValidElement, useState, type ReactNode, type RefObject } from 'react';
import type { PresenterView } from '../../api/types';
import { formatClock, formatElapsed } from '../format';
import { TalkLength } from '../TalkLength';
import type { PresentationConnection, PresentationState, TimerCommand } from '../types';
import { PresenterMoreMenu } from './PresenterMoreMenu';

// What the bar needs on a tablet, where it is one row of at most 56 px and the rest is in the More panel.
export type TopBarTablet = {
  notesShown: boolean;
  onNotes(): void;
  phonesConnected: number;
  onPhone(): void;
  // The audience window: here now, here and since closed, or never here.
  audience: 'open' | 'closed' | 'never';
  onAudience(): void;
  moreRef: RefObject<HTMLButtonElement | null>;
};

type Props = {
  view: PresenterView;
  state: PresentationState;
  elapsedMs: number;
  clockMinutes: number;
  onTimer(cmd: TimerCommand): void;
  // A chip another feature puts at the start of the right-hand group (P10). Its wrapper renders only when given.
  liveChip?: ReactNode;
  // The subtitles chip, drawn directly before the live chip; its wrapper renders only when given.
  captionsChip?: ReactNode;
  // The Reading in counter (SW-886 K11), drawn just before the live chip. Its wrapper renders only when given.
  readingIn?: ReactNode;
  tablet?: TopBarTablet;
  // On a tablet liveChip is the status alone, in the bar: these are the More panel's live controls, which call onEnded
  // once they have ended the session, and the live error, shown in the panel while that is open, else on a line under
  // the bar.
  liveControls?(onEnded: () => void): ReactNode;
  liveError?: ReactNode;
};

const FIVE_MINUTES_MS = 5 * 60 * 1000;

const TABLET_BUTTON =
  'inline-flex items-center justify-center rounded-lg bg-white/[.07] text-slate-200 hover:bg-white/[.14] focus-visible:outline-2 focus-visible:outline-indigo-300';

type Tone = 'plain' | 'amber' | 'red';

// The timer's colour from the time left (D5): plain without a talk length, amber at 5 minutes or less, red once over.
function toneOf(leftMs: number | null): Tone {
  if (leftMs === null) return 'plain';
  if (leftMs < 0) return 'red';
  return leftMs <= FIVE_MINUTES_MS ? 'amber' : 'plain';
}

const TONE_CLASS: Record<Tone, string> = {
  plain: 'text-slate-200',
  amber: 'text-amber-400',
  red: 'text-red-400',
};

// True for anything React would draw: not null, undefined, a boolean or an empty string.
function isRenderable(node: ReactNode): boolean {
  if (node === null || node === undefined || typeof node === 'boolean' || node === '') return false;
  if (Array.isArray(node)) return node.some(isRenderable);
  return typeof node === 'object' ? isValidElement(node) || Symbol.iterator in node : true;
}

// A device chip's text, which is kept for screen readers only while Reading in is drawn and the bar has less than
// 1320 px of content width (D17): the compact Reading in alone does not fit the bar on one row there. The chip's dot
// stays.
const TEXT_WHEN_SHORT_OF_ROOM =
  'group-has-[[data-testid=reading-in]]/topbar:@max-[1320px]/topbar:sr-only';
// The device chip's own gap between its kind and its label.
const CHIP_TEXT = `inline-flex items-center gap-1.5 ${TEXT_WHEN_SHORT_OF_ROOM}`;

function Chip({ connection }: { connection: PresentationConnection }) {
  const kind = connection.role === 'audience' ? 'Audience' : 'Phone';
  return (
    <span
      data-testid="presenter-chip"
      data-role={connection.role}
      title={`${kind} ${connection.label}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[.06] px-2.5 py-1 text-xs text-slate-400"
    >
      <i aria-hidden className="size-[7px] rounded-full bg-emerald-400" />
      <span className={CHIP_TEXT}>
        {/* Below the wide breakpoint the kind is left to the title and to screen readers, to keep the bar on one row. */}
        <span className="sr-only min-[1500px]:not-sr-only">{kind}</span>{' '}
        <b className="max-w-[9rem] truncate font-medium text-slate-200 min-[1500px]:max-w-none min-[1500px]:overflow-visible min-[1500px]:text-clip">
          {connection.label}
        </b>
      </span>
    </span>
  );
}

// The presenter window's top bar: the deck's title and current part on the left; on the right the Reading in counter
// and the live chip (each when given), the timer with its time left, the clock, the pause and reset buttons, and a chip per connected audience
// window and phone.
export function PresenterTopBar({
  view,
  state,
  elapsedMs,
  clockMinutes,
  onTimer,
  liveChip,
  readingIn,
  captionsChip,
  tablet,
  liveControls,
  liveError,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  // A screen folded to a phone size has no panel, and unfolding it doesn't bring one back.
  if (!tablet && moreOpen) setMoreOpen(false);
  const running = state.timer.state === 'running';
  const paused = state.timer.state === 'paused';
  const startName = paused ? 'Resume timer' : 'Start timer';
  const partNumber = view.slides[state.slide - 1]?.part ?? null;
  const part = partNumber === null ? null : (view.parts[partNumber - 1]?.name ?? null);
  const leftMs = state.talkMinutes === null ? null : state.talkMinutes * 60 * 1000 - elapsedMs;
  const tone = toneOf(leftMs);
  const length = state.talkMinutes === null ? null : formatElapsed(state.talkMinutes * 60 * 1000);
  const audience = state.connected.filter((c) => c.role === 'audience');
  const phones = state.connected.filter((c) => c.role === 'phone');
  const iconButton =
    'inline-grid size-7 place-items-center rounded-lg bg-white/[.07] text-slate-200 hover:bg-white/[.14] focus-visible:outline-2 focus-visible:outline-indigo-300';

  const timeLeft =
    leftMs === null
      ? null
      : leftMs >= 0
        ? `${formatElapsed(leftMs)} left`
        : `${formatElapsed(-leftMs)} over`;
  const timer = (
    <div className="grid justify-items-center gap-0.5">
      <span
        data-testid="presenter-timer"
        data-state={state.timer.state}
        data-tone={tone}
        className={`font-mono text-[22px] font-medium leading-none tabular-nums tracking-[.02em] ${TONE_CLASS[tone]} ${paused ? 'opacity-60' : ''}`}
      >
        {formatElapsed(elapsedMs)}
      </span>
      {paused && (
        <span
          data-testid="presenter-timer-paused"
          className="text-[10px] font-semibold uppercase leading-none tracking-[.08em] text-slate-300"
        >
          Paused
        </span>
      )}
    </div>
  );
  const pauseIcon = (
    <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-3.5">
      {running ? (
        <>
          <rect x="6" y="5" width="4" height="14" rx="1" />
          <rect x="14" y="5" width="4" height="14" rx="1" />
        </>
      ) : (
        <path d="M7 5l12 7-12 7z" />
      )}
    </svg>
  );
  const pause = (
    <button
      type="button"
      data-testid="presenter-timer-pause"
      className={iconButton}
      aria-label={running ? 'Pause timer' : startName}
      title={running ? 'Pause timer' : startName}
      onClick={() => onTimer(running ? 'pause' : 'resume')}
    >
      {pauseIcon}
    </button>
  );
  const devices = (
    <>
      {audience.length === 0 ? (
        <span
          data-testid="presenter-no-audience"
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[.06] px-2.5 py-1 text-xs text-slate-400"
        >
          <i aria-hidden className="size-[7px] rounded-full bg-slate-500" />
          <span className={TEXT_WHEN_SHORT_OF_ROOM}>No audience window</span>
        </span>
      ) : (
        audience.map((c) => <Chip key={c.clientId} connection={c} />)
      )}
      {phones.map((c) => (
        <Chip key={c.clientId} connection={c} />
      ))}
    </>
  );

  if (tablet) {
    const { moreRef, ...panel } = tablet;
    const position = `${state.slide}${state.step > 0 ? `.${state.step}` : ''}`;
    // One row from 600 px wide. Sizes of text are in rem, so that they grow with it; the gaps are not, to leave it
    // the room. What gives way as room gets short (the container is in rem too): the word "joined" and a subtitles
    // chip that is all well, then the number of slides, then the live status, which scrolls sideways between the timer
    // and More. A subtitles chip with something to say stays whole: in the shortest bar the slide's number leaves for it.
    return (
      <>
        <header
          data-testid="presenter-top-bar"
          className="group/topbar @container/topbar flex h-14 shrink-0 items-center gap-[8px] border-b border-slate-800 px-[10px] text-[0.8125rem] whitespace-nowrap text-slate-200"
        >
          <span
            data-testid="presenter-position"
            className="relative shrink-0 font-mono text-sm @max-[20rem]/topbar:group-has-[[data-state]:is([role=status]):not([data-state=live])]/topbar:sr-only"
          >
            {position}
            <span className="@max-[36rem]/topbar:sr-only"> / {view.slides.length}</span>
          </span>
          <div className="grid shrink-0 justify-items-center gap-px leading-none">
            <span
              data-testid="presenter-timer"
              data-state={state.timer.state}
              data-tone={tone}
              className={`font-mono text-[1.375rem] font-medium tabular-nums tracking-[.02em] ${TONE_CLASS[tone]} ${paused ? 'opacity-60' : ''}`}
            >
              {formatElapsed(elapsedMs)}
            </span>
            {paused && (
              <span
                data-testid="presenter-timer-paused"
                className="text-[0.625rem] font-semibold uppercase tracking-[.08em] text-slate-300"
              >
                Paused
              </span>
            )}
            {timeLeft !== null && (
              <span data-testid="presenter-time-left" className="text-[0.71875rem] text-slate-400">
                {timeLeft}
              </span>
            )}
          </div>
          <button
            type="button"
            data-testid="presenter-timer-pause"
            className={`${TABLET_BUTTON} size-[44px] shrink-0`}
            aria-label={running ? 'Pause timer' : startName}
            title={running ? 'Pause timer' : startName}
            onClick={() => onTimer(running ? 'pause' : 'resume')}
          >
            {pauseIcon}
          </button>
          {/* Holds what is read out but not seen (relative), and a focus ring (the padding). The live status scrolls
              in a box of its own; this one scrolls only where the two have no room. */}
          <div className="relative ml-auto flex min-w-[44px] items-center gap-[8px] overflow-x-auto p-[3px]">
            {isRenderable(captionsChip) && captionsChip}
            {isRenderable(liveChip) && (
              // The padding holds a focus ring, and the margin takes its room back.
              <div
                data-testid="presenter-live-chip"
                className="relative -m-[3px] flex min-w-[44px] items-center gap-[8px] overflow-x-auto p-[3px]"
              >
                {liveChip}
              </div>
            )}
          </div>
          <button
            ref={moreRef}
            type="button"
            data-testid="presenter-more"
            aria-haspopup="dialog"
            className={`${TABLET_BUTTON} h-[44px] min-w-[44px] shrink-0 px-[10px] font-semibold`}
            onClick={(event) => {
              // A tap doesn't focus a button in every browser, and the panel gives the focus back to what had it.
              event.currentTarget.focus();
              setMoreOpen(true);
            }}
          >
            More
          </button>
        </header>
        {!moreOpen && liveError && (
          <div data-under-bar className="bg-[#c0362c]/25 px-4 py-2">
            {liveError}
          </div>
        )}
        {moreOpen && (
          <PresenterMoreMenu
            view={view}
            state={state}
            clockMinutes={clockMinutes}
            onTimer={onTimer}
            tablet={panel}
            readingIn={readingIn}
            liveControls={liveControls?.(() => setMoreOpen(false))}
            liveError={liveError}
            onClose={() => setMoreOpen(false)}
            button={moreRef}
          />
        )}
      </>
    );
  }

  return (
    <header
      data-testid="presenter-top-bar"
      className="group/topbar @container/topbar flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-slate-800 px-4 py-2.5 text-[13px] text-slate-200"
    >
      {/* Takes what the right-hand group leaves, so a long title is cut short and never makes a second row. */}
      <div className="flex min-w-0 flex-[1_1_10rem] items-center gap-3.5">
        <span data-testid="presenter-title" title={view.title} className="truncate font-semibold">
          {view.title}
        </span>
        {part !== null && (
          <span
            data-testid="presenter-part"
            title={part}
            className="truncate rounded-[5px] bg-indigo-300/[.12] px-2 py-[5px] text-[11px] font-semibold uppercase leading-none tracking-[.12em] text-indigo-300"
          >
            {part}
          </span>
        )}
      </div>
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-3.5">
        {/* ReadingIn draws nothing while translations are off: the empty wrapper then takes no place or gap in the row. */}
        {isRenderable(readingIn) && (
          <div data-testid="presenter-reading-in" className="empty:hidden">
            {readingIn}
          </div>
        )}
        {isRenderable(captionsChip) && captionsChip}
        {isRenderable(liveChip) && (
          <div data-testid="presenter-live-chip" className="min-w-0">
            {liveChip}
          </div>
        )}
        {/* With large text on a narrow screen the buttons go to a row of their own. */}
        <div className="flex flex-wrap items-center gap-2.5">
          {timer}
          <div className="text-[11.5px] leading-tight text-slate-400">
            <div data-testid={leftMs === null ? undefined : 'presenter-time-left'}>
              {timeLeft !== null && `${timeLeft} of `}
              <TalkLength
                deckId={view.id}
                minutes={state.talkMinutes}
                text={length ?? 'Set length'}
                name={length ? `Change the talk length, ${length}` : 'Set length of the talk'}
                className="tap rounded font-mono font-medium text-slate-200 underline decoration-dotted underline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-indigo-300"
              />
            </div>
            <div>
              clock{' '}
              <b data-testid="presenter-clock" className="font-mono font-medium text-slate-200">
                {formatClock(clockMinutes)}
              </b>
            </div>
          </div>
          {pause}
          <button
            type="button"
            data-testid="presenter-timer-reset"
            className={iconButton}
            aria-label="Reset timer (T)"
            title="Reset timer (T)"
            onClick={() => onTimer('reset')}
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="size-3.5"
            >
              <path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4" />
            </svg>
          </button>
        </div>
        <span aria-hidden className="h-[26px] w-px bg-slate-800" />
        <div className="flex flex-wrap items-center gap-2">{devices}</div>
      </div>
    </header>
  );
}
