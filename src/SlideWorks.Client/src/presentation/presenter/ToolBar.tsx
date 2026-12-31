import { useId, type ReactNode, type Ref } from 'react';
import { QUICK_POLL_TEST_IDS } from '../../quickPolls/testIds';
import { useAsk } from '../../quickPolls/useAsk';

export type ToolBarProps = {
  overviewOpen: boolean;
  notesShown: boolean;
  skipDeepDives: boolean;
  black: boolean;
  phonesConnected: number;
  onOverview(): void;
  onNotes(): void;
  onSkip(): void;
  onBlack(): void;
  onPhone(): void;
  // The Questions panel (SW-9 Q9): its tool is drawn only when onQuestions is given. questionsCount is the questions
  // waiting or open, shown as a badge on the tool when above 0, so a closed panel still says questions are arriving.
  questionsOpen?: boolean;
  questionsCount?: number;
  onQuestions?(): void;
  // Where focus goes back to when the overview or the phone dialog closes.
  overviewRef?: Ref<HTMLButtonElement>;
  phoneRef?: Ref<HTMLButtonElement>;
  questionsRef?: Ref<HTMLButtonElement>;
  // The countdown's tool (SW-614 C6): drawn only when given, which is for a deck with a timer. Pressed while one runs,
  // off while the window has no countdown panel. Not in the tablet bar: the panel has the buttons.
  countdown?: { pressed: boolean; available: boolean; onToggle(): void };
  // Given on a tablet: one 64 px row that never wraps, with the tools on the left half, Previous and Next on the right
  // half, and no Notes or Phone tool (the top bar's More panel has them). Where large text leaves a half too narrow for
  // four words in a row, the tools go two by two without their icons and the bar grows.
  tablet?: {
    // The accessible names of the move buttons, naming where each goes.
    nextName: string;
    previousName: string;
    onNext(): void;
    onPrevious(): void;
  };
};

// The Questions tool's test id and its count badge's (SW-9). SW-4's other tool ids are literals below.
export const QUESTIONS_TOOL_TEST_ID = 'presenter-tool-questions';
export const QUESTIONS_TOOL_COUNT_TEST_ID = 'presenter-tool-questions-count';

// The presenter window's tool bar: Overview, Notes, Skip deep dives, Blackout and Questions, each with its key, and the
// phone button on the right. The toggles say whether they are on with aria-pressed.
export function ToolBar({
  overviewOpen,
  notesShown,
  skipDeepDives,
  black,
  phonesConnected,
  onOverview,
  onNotes,
  onSkip,
  onBlack,
  onPhone,
  questionsOpen = false,
  questionsCount,
  onQuestions,
  overviewRef,
  phoneRef,
  questionsRef,
  countdown,
  tablet,
}: ToolBarProps) {
  const compact = tablet !== undefined;
  // Ask the room (SW-619): on a tablet it is in the More menu instead.
  const ask = useAsk();
  const reasonId = useId();
  const overview = (
    <Tool
      compact={compact}
      testId="presenter-tool-overview"
      pressed={overviewOpen}
      shortcut="O"
      icon={ICONS.overview}
      onClick={onOverview}
      buttonRef={overviewRef}
    >
      Overview
    </Tool>
  );
  const skip = (
    <Tool
      compact={compact}
      testId="presenter-tool-skip"
      pressed={skipDeepDives}
      shortcut="D"
      icon={ICONS.skip}
      onClick={onSkip}
    >
      Skip deep dives
    </Tool>
  );
  const blackout = (
    <Tool
      compact={compact}
      testId="presenter-tool-black"
      pressed={black}
      shortcut="B"
      icon={ICONS.black}
      onClick={onBlack}
    >
      Blackout
    </Tool>
  );
  const questions = onQuestions && (
    <Tool
      compact={compact}
      testId={QUESTIONS_TOOL_TEST_ID}
      pressed={questionsOpen}
      shortcut="Q"
      icon={ICONS.questions}
      onClick={onQuestions}
      buttonRef={questionsRef}
    >
      Questions
      {questionsCount !== undefined && questionsCount > 0 && (
        <span
          data-testid={QUESTIONS_TOOL_COUNT_TEST_ID}
          className={`rounded-full bg-[#8ea5ff] px-1.5 font-semibold text-[#0a0e16] ${compact ? 'text-[0.65625rem]' : 'text-[10.5px]'}`}
        >
          <span className="sr-only">, </span>
          {questionsCount}
          <span className="sr-only"> to answer</span>
        </span>
      )}
    </Tool>
  );

  if (tablet) {
    // The bar's own sizes are px, so that larger text takes no room from the buttons. The 16 px between the halves
    // keeps every button 8 px from a foldable's fold.
    return (
      <nav
        aria-label="Presenter tools"
        className="grid min-h-[64px] shrink-0 grid-cols-2 gap-x-[16px] border-t border-[#1f2937] px-[12px] py-[7.5px]"
      >
        <div className="@container min-w-0">
          {/* The rem of a container query follows the text size: four words need 16 of them. */}
          <div className="grid h-full auto-cols-fr grid-flow-col gap-[4px] @max-[16rem]:grid-flow-row @max-[16rem]:grid-cols-2 @max-[16rem]:[&_svg]:hidden">
            {overview}
            {skip}
            {blackout}
            {questions}
          </div>
        </div>
        <div className="flex min-w-0 gap-[8px]">
          <button
            type="button"
            data-testid="presenter-previous"
            aria-label={tablet.previousName}
            title={tablet.previousName}
            className={`${MOVE} w-[72px] shrink-0 bg-white/10 hover:bg-white/15`}
            onClick={tablet.onPrevious}
          >
            <Icon className="size-6">{ICONS.previous}</Icon>
          </button>
          <button
            type="button"
            data-testid="presenter-next-button"
            aria-label={tablet.nextName}
            title={tablet.nextName}
            className={`${MOVE} flex-1 bg-[#3b5bdb] text-white hover:bg-[#4a69e2]`}
            onClick={tablet.onNext}
          >
            <Icon className="size-6">{ICONS.next}</Icon>
          </button>
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Presenter tools"
      className="flex flex-wrap items-center gap-2 border-t border-[#1f2937] px-4 pt-2.5 pb-3.5"
    >
      {overview}
      <Tool
        compact={false}
        testId="presenter-tool-notes"
        pressed={notesShown}
        shortcut="N"
        icon={ICONS.notes}
        onClick={onNotes}
      >
        Notes
      </Tool>
      {ask && (
        <>
          <Tool
            compact={false}
            testId={QUICK_POLL_TEST_IDS.presenterAsk}
            pressed={ask.open || ask.showing}
            shortcut="P"
            icon={ICONS.ask}
            onClick={ask.toggle}
            buttonRef={ask.buttonRef}
            off={ask.off ?? undefined}
            describedBy={ask.off === null ? undefined : reasonId}
          >
            Ask the room
          </Tool>
          {ask.off !== null && (
            <span
              id={reasonId}
              data-testid={QUICK_POLL_TEST_IDS.presenterAskReason}
              // While a quick poll shows, its panel says so to the eye.
              className={ask.showing ? 'sr-only' : 'text-[12px] text-[#94a3b8]'}
            >
              {ask.off}
            </span>
          )}
        </>
      )}
      {skip}
      {blackout}
      {questions}
      {countdown && (
        <Tool
          compact={false}
          testId="presenter-tool-countdown"
          pressed={countdown.pressed}
          shortcut="C"
          icon={ICONS.countdown}
          off={countdown.available ? undefined : 'This slide has no countdown'}
          onClick={countdown.onToggle}
        >
          Countdown
        </Tool>
      )}
      <button
        ref={phoneRef}
        type="button"
        data-testid="presenter-tool-phone"
        data-connected={phonesConnected > 0}
        className="ml-auto inline-flex items-center gap-2 rounded-md border border-[#8ea5ff]/50 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#8ea5ff] data-[connected=true]:bg-[#8ea5ff]/20 data-[connected=true]:ring-1 data-[connected=true]:ring-[#8ea5ff]/60"
        onClick={onPhone}
      >
        <Icon>{ICONS.phone}</Icon>
        {phonesConnected > 0
          ? `Phone connected${phonesConnected > 1 ? ` (${phonesConnected})` : ''}`
          : 'Use your phone as a remote'}
      </button>
    </nav>
  );
}

const MOVE =
  'grid min-h-[48px] place-items-center rounded-md focus-visible:outline-2 focus-visible:outline-[#8ea5ff]';

// The phone remote's icons for the same things, so one tool looks the same on both.
const ICONS = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  notes: <path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7" />,
  skip: <path d="M5 12h14M13 6l6 6-6 6M3 5v14" />,
  ask: <path d="M4 5h16v11H9l-5 4zM12 8v5M9.5 10.5h5" />,
  black: <rect x="3" y="5" width="18" height="14" rx="2" fill="currentColor" />,
  questions: <path d="M4 5h16v11H9l-5 4z" />,
  countdown: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l3 2M9 2h6" />
    </>
  ),
  previous: <path d="M15 6l-6 6 6 6" />,
  next: <path d="M9 6l6 6-6 6" />,
  phone: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
};

function Icon({ children, className = 'size-3.5' }: { children: ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

type ToolProps = {
  testId: string;
  pressed: boolean;
  shortcut: string;
  icon: ReactNode;
  onClick(): void;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
  // The tablet bar's tool: the icon over the words, an equal share of the row, and no key to name.
  compact: boolean;
  // Why the tool can't be used now: it is grey, says so in its title and does nothing. It can still take focus.
  off?: string;
  // The id of a text beside the tool that says why it is off, instead of the title.
  describedBy?: string;
};

const TOOL =
  'rounded-md bg-white/5 font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-pressed:bg-[#8ea5ff]/20 aria-pressed:ring-1 aria-pressed:ring-[#8ea5ff]/60 aria-disabled:cursor-default aria-disabled:text-[#64748b] aria-disabled:hover:bg-white/5';
const WIDE_TOOL = `inline-flex items-center gap-2 px-3 py-1.5 text-[12.5px] ${TOOL}`;
const COMPACT_TOOL = `flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 px-px text-center text-[0.6875rem] leading-tight ${TOOL}`;

function Tool({
  testId,
  pressed,
  shortcut,
  icon,
  onClick,
  buttonRef,
  compact,
  off,
  describedBy,
  children,
}: ToolProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      aria-disabled={off === undefined ? undefined : true}
      aria-describedby={describedBy}
      title={describedBy === undefined ? off : undefined}
      className={compact ? COMPACT_TOOL : WIDE_TOOL}
      onClick={off === undefined ? onClick : undefined}
    >
      <Icon>{icon}</Icon>
      {children}
      {!compact && (
        <kbd
          aria-hidden
          className="rounded border border-[#334155] px-1.5 py-0.5 font-mono text-[10.5px] text-[#64748b]"
        >
          {shortcut}
        </kbd>
      )}
    </button>
  );
}
