import type { ReactNode, Ref } from 'react';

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
}: ToolBarProps) {
  return (
    <nav
      aria-label="Presenter tools"
      className="flex flex-wrap items-center gap-2 border-t border-[#1f2937] px-4 pt-2.5 pb-3.5"
    >
      <Tool
        testId="presenter-tool-overview"
        pressed={overviewOpen}
        shortcut="O"
        icon={ICONS.overview}
        onClick={onOverview}
        buttonRef={overviewRef}
      >
        Overview
      </Tool>
      <Tool
        testId="presenter-tool-notes"
        pressed={notesShown}
        shortcut="N"
        icon={ICONS.notes}
        onClick={onNotes}
      >
        Notes
      </Tool>
      <Tool
        testId="presenter-tool-skip"
        pressed={skipDeepDives}
        shortcut="D"
        icon={ICONS.skip}
        onClick={onSkip}
      >
        Skip deep dives
      </Tool>
      <Tool
        testId="presenter-tool-black"
        pressed={black}
        shortcut="B"
        icon={ICONS.black}
        onClick={onBlack}
      >
        Blackout
      </Tool>
      {onQuestions && (
        <Tool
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
              className="rounded-full bg-[#8ea5ff] px-1.5 text-[10.5px] font-semibold text-[#0a0e16]"
            >
              <span className="sr-only">, </span>
              {questionsCount}
              <span className="sr-only"> to answer</span>
            </span>
          )}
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
  black: <rect x="3" y="5" width="18" height="14" rx="2" fill="currentColor" />,
  questions: <path d="M4 5h16v11H9l-5 4z" />,
  phone: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
};

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5"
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
};

function Tool({ testId, pressed, shortcut, icon, onClick, buttonRef, children }: ToolProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      className="inline-flex items-center gap-2 rounded-md bg-white/5 px-3 py-1.5 text-[12.5px] font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-pressed:bg-[#8ea5ff]/20 aria-pressed:ring-1 aria-pressed:ring-[#8ea5ff]/60"
      onClick={onClick}
    >
      <Icon>{icon}</Icon>
      {children}
      <kbd
        aria-hidden
        className="rounded border border-[#334155] px-1.5 py-0.5 font-mono text-[10.5px] text-[#64748b]"
      >
        {shortcut}
      </kbd>
    </button>
  );
}
