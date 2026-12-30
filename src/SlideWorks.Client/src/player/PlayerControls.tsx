import type { ReactNode, Ref } from 'react';
import { useEffect, useRef, useState } from 'react';
import { LiveChip } from '../live/LiveChip';
import { formatHash, type PlayerPosition } from './parseHash';

type PlayerControlsProps = {
  deckTitle: string;
  position: PlayerPosition;
  total: number;
  steps: number;
  canFullscreen: boolean;
  fullscreen: boolean;
  onPrevious(): void;
  onNext(): void;
  onFullscreen(): void;
  // The deck's look.joinBar, so the live chip's toggle follows a change made anywhere.
  joinBar: boolean;
  // False in the audience window, which follows the talk and never goes live itself. Defaults to true.
  liveChip?: boolean;
  // The owner's bar also holds Go live, so on a phone the step dots give up their room.
  owner?: boolean;
  // What leads the bar: the way back to the deck, for those who have one.
  leading?: ReactNode;
  // What ends the bar: the reviewer's Feedback button, for those who can comment.
  trailing?: ReactNode;
  nextRef?: Ref<HTMLButtonElement>;
};

// On a narrow phone the buttons are 40 px wide, so the bar stays on one row from 320 to 430 px, with 8 px between them
// from 360 px.
const BUTTON =
  'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-white/10 text-slate-200 max-md:size-12 sideways:size-12 max-[26.9375rem]:w-10 ' +
  'hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#93a8ff]';

const SHOW_MESSAGE_MS = 2500;

type Feedback = { hash: string; result: 'copied' | 'failed' };

// Copies this page's address with the player's hash for the current slide. A
// short message above the button says it worked, or that the browser refused
// (the person then copies the address bar by hand). "Link copied" belongs to the
// slide it was made on, so moving on hides it while the button stays mounted
// (and keeps focus); a refusal is never hidden, since the person would otherwise
// believe the link was copied. Only the latest click's write may set the message,
// so an older write that settles late can't replace a newer answer. The message
// goes away 2.5 s after the write settles, not after the click, so a slow
// permission prompt still gets its answer shown.
function CopyLinkButton({ position }: { position: PlayerPosition }) {
  const hash = formatHash(position);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const latestRequest = useRef(0);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), SHOW_MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  const onClick = () => {
    const url = new URL(window.location.href);
    url.hash = hash;
    const request = ++latestRequest.current;
    setFeedback(null);
    // navigator.clipboard is undefined outside a secure context, whatever the type declarations say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    const settle = (result: Feedback['result']) => {
      if (request === latestRequest.current) setFeedback({ hash, result });
    };
    if (!clipboard) {
      settle('failed');
      return;
    }
    try {
      clipboard.writeText(url.href).then(
        () => settle('copied'),
        () => settle('failed'),
      );
    } catch {
      settle('failed');
    }
  };
  const result =
    feedback?.result === 'failed' || feedback?.hash === hash ? (feedback?.result ?? null) : null;
  const message =
    result === 'copied'
      ? 'Link copied'
      : result === 'failed'
        ? "Couldn't copy · copy the address bar instead"
        : '';
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        data-testid="player-copy-link"
        aria-label="Copy link to this slide"
        title="Copy link to this slide"
        className={BUTTON}
        onClick={onClick}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
        </svg>
      </button>
      <span
        data-testid="player-copy-link-message"
        role={result === 'failed' ? 'alert' : 'status'}
        hidden={!result}
        className="absolute right-0 bottom-full z-10 mb-2 w-max max-w-[min(18rem,calc(100vw-2rem))] rounded-lg bg-slate-900 px-3 py-1.5 text-center text-xs text-slate-100 shadow-lg"
      >
        {message}
      </span>
    </span>
  );
}

// The bar under the stage: previous and next, "n / total", one dot per step of
// the current slide, the deck's progress, copy link, and fullscreen (or exit fullscreen).
export function PlayerControls({
  deckTitle,
  position,
  total,
  steps,
  canFullscreen,
  fullscreen,
  onPrevious,
  onNext,
  onFullscreen,
  joinBar,
  liveChip = true,
  owner = false,
  leading,
  trailing,
  nextRef,
}: PlayerControlsProps) {
  const progress = total > 0 ? (position.slide / total) * 100 : 0;
  return (
    <div
      data-testid="player-controls"
      className={`relative flex min-h-14 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 px-4 py-2 font-sans text-[12.5px] font-medium text-slate-300 max-md:gap-x-2 max-md:px-2 max-[26.9375rem]:px-1 max-[22.5rem]:gap-x-0`}
    >
      {leading}
      <button
        type="button"
        data-testid="player-previous"
        aria-label="Previous"
        className={BUTTON}
        onClick={onPrevious}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <button
        ref={nextRef}
        type="button"
        data-testid="player-next"
        aria-label="Next"
        className={BUTTON}
        onClick={onNext}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <span
        data-testid="player-count"
        className="min-w-16 text-center font-mono whitespace-nowrap max-md:min-w-10 max-[26.9375rem]:min-w-9 max-[24.375rem]:-mx-1 max-[24.375rem]:flex-1"
        aria-live="polite"
      >
        {position.slide} / {total}
      </span>
      <span
        data-testid="player-steps"
        className={`flex gap-1 max-[22.5rem]:gap-0.5 ${owner ? 'max-[25rem]:hidden' : ''}`}
        role="img"
        aria-label={`Step ${position.step} of ${steps}`}
        hidden={steps === 0}
      >
        {Array.from({ length: steps }, (_, index) => (
          <i
            key={index}
            className={`size-1.5 rounded-full ${index < position.step ? 'bg-[#a5b8ff]' : 'bg-white/20'}`}
          />
        ))}
      </span>
      {/* Below 390 px the row has no room for the line, so it runs along the top of the bar. */}
      <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-sm bg-white/10 max-[24.375rem]:absolute max-[24.375rem]:inset-x-0 max-[24.375rem]:top-0 max-[24.375rem]:h-0.5">
        <i
          data-testid="player-progress"
          className="block h-full bg-[#6d8bff] motion-safe:transition-[width] motion-safe:duration-300"
          style={{ width: `${progress}%` }}
        />
      </span>
      {liveChip && <LiveChip deckTitle={deckTitle} joinBar={joinBar} />}
      <CopyLinkButton position={position} />
      {canFullscreen && (
        <button
          type="button"
          data-testid="player-fullscreen"
          aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          title={fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
          className={BUTTON}
          onClick={onFullscreen}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </svg>
        </button>
      )}
      {trailing}
    </div>
  );
}
