import { useId, type ReactNode, type Ref } from 'react';
import { QUICK_POLL_TEST_IDS } from '../../quickPolls/testIds';

type Props = {
  skipDeepDives: boolean;
  black: boolean;
  disabled: boolean;
  onSlides(): void;
  onSkip(): void;
  onBlack(): void;
  // The deck's join bar (the QR code and the code on every slide), only while the deck is live: with no live session
  // there is no bar to show, so there is no button.
  joinBar?: { on: boolean; onToggle(): void };
  // Ask the room (SW-619): off with its reason as the button's description, when `off` is given.
  ask: { off: string | null; onOpen(): void; buttonRef?: Ref<HTMLButtonElement> };
  // The Slides button, so the page can give it focus back when the sheet closes.
  slidesRef?: Ref<HTMLButtonElement>;
};

function Action({
  testId,
  label,
  pressed,
  pressedClass = 'aria-pressed:bg-indigo-300/20 aria-pressed:text-indigo-100',
  disabled,
  off,
  describedBy,
  look = 'bg-white/5 text-slate-400',
  onClick,
  buttonRef,
  children,
}: {
  testId: string;
  label: string;
  pressed?: boolean;
  pressedClass?: string;
  disabled: boolean;
  // Why it can't be used now: faded and does nothing, but it can still take focus, unlike a disabled one.
  off?: string;
  describedBy?: string;
  look?: string;
  onClick(): void;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      disabled={disabled}
      aria-disabled={off === undefined ? undefined : true}
      aria-describedby={describedBy}
      title={off}
      onClick={off === undefined ? onClick : undefined}
      className={`grid justify-items-center gap-1 rounded-xl px-0.5 py-2 text-center text-[11px] sideways:min-h-11 sideways:content-center sideways:gap-0.5 sideways:py-1 leading-tight font-medium focus-visible:outline-2 focus-visible:outline-indigo-300 disabled:opacity-40 aria-disabled:opacity-45 ${look} ${pressedClass}`}
    >
      {children}
      {label}
    </button>
  );
}

// Slides (opens the slides sheet), Skip deep dives and Blackout, both toggles that show their pressed state, and Join
// code while the deck is live (SW-609): a toggle for the join bar on the room's screen.
export function ActionRow({
  skipDeepDives,
  black,
  disabled,
  onSlides,
  onSkip,
  onBlack,
  joinBar,
  ask,
  slidesRef,
}: Props) {
  const reasonId = useId();
  return (
    // As many to a row as fit whole words: the width is in rem, so large text wraps the row instead of cutting it.
    <div className="grid grid-cols-[repeat(auto-fit,minmax(3.25rem,1fr))] gap-1.5 px-4 pb-4 sideways:pb-2">
      <Action
        testId="speaker-slides"
        label="Slides"
        disabled={disabled}
        onClick={onSlides}
        buttonRef={slidesRef}
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="size-4 text-slate-200"
        >
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      </Action>
      <Action
        testId={QUICK_POLL_TEST_IDS.remoteAsk}
        label="Ask the room"
        disabled={disabled}
        off={ask.off ?? undefined}
        describedBy={ask.off === null ? undefined : reasonId}
        onClick={ask.onOpen}
        buttonRef={ask.buttonRef}
        look="bg-[#3b5bdb]/45 text-indigo-100"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="size-4 text-slate-200"
        >
          <path d="M4 5h16v11H9l-5 4zM12 8v5M9.5 10.5h5" />
        </svg>
      </Action>
      {ask.off !== null && (
        <span id={reasonId} className="sr-only">
          {ask.off}
        </span>
      )}
      <Action
        testId="speaker-skip"
        label="Skip deep dives"
        pressed={skipDeepDives}
        pressedClass="aria-pressed:bg-violet-500/30 aria-pressed:text-violet-200"
        disabled={disabled}
        onClick={onSkip}
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="size-4 text-slate-200"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
          <path d="M3 5v14" />
        </svg>
      </Action>
      <Action
        testId="speaker-blackout"
        label="Blackout"
        pressed={black}
        pressedClass="aria-pressed:bg-white aria-pressed:text-black"
        disabled={disabled}
        onClick={onBlack}
      >
        <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-4">
          <rect x="3" y="5" width="18" height="14" rx="2" />
        </svg>
      </Action>
      {joinBar && (
        <Action
          testId="speaker-join-bar"
          label="Join code"
          pressed={joinBar.on}
          pressedClass="aria-pressed:bg-emerald-400/25 aria-pressed:text-emerald-100"
          disabled={disabled}
          onClick={joinBar.onToggle}
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="size-4 text-slate-200"
          >
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <path d="M14 14h3v3h-3zM20 14v.01M20 20v.01M17 20v.01M20 17v.01" />
          </svg>
        </Action>
      )}
    </div>
  );
}
