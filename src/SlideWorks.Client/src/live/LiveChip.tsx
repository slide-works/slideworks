import { useEffect, useRef, useState } from 'react';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { languageOf } from '../translations/languages';
import { useLiveSessionContext } from './LiveSessionProvider';

// The player bar's buttons are one height: 36 px on a laptop, 48 px on a phone (below 48rem) for fingers, where they
// are also narrower so that the live controls stay on one row down to 320 px.
const FULL_BUTTON =
  'inline-flex h-9 min-w-9 shrink-0 cursor-pointer items-center justify-center rounded-md px-3.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#93a8ff] max-md:h-12 max-md:min-w-12 max-md:px-1 sideways:h-12 sideways:min-w-12';
// The presenter window's top bar is a desktop bar with the timer and its controls beside the chip, so it takes the
// smaller buttons of its other controls (the mockups' 28 px row).
const COMPACT_BUTTON =
  'inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center rounded-md px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#93a8ff]';

// The live chip: the owner's control for going live and ending (SW-5 P1/P2, mockup section 03). Not live: an accent Go
// live. Live: one green pill with the code and the joined count, the join bar and Captions toggles (with the big screen's
// captions language while Captions is on and the deck has translation languages), and a red-tinted End. Drawn for the owner only. joinBar and captions are the deck's look values when the page knows them, so the
// toggles follow a change made elsewhere; with none, the live session's own answer.
export function LiveChip({
  deckTitle,
  joinBar,
  captions,
  captionsRead,
  compact = false,
}: {
  deckTitle: string;
  joinBar?: boolean;
  captions?: boolean;
  // Identifies the read of the look that captions came from; a new one drops this window's own change, whatever value it carried.
  captionsRead?: object;
  compact?: boolean;
}) {
  const { live, liveView, error } = useLiveSessionContext();
  const captionsChoice = useCaptionsChoice(captions, captionsRead);
  // No live view: not the owner (nothing to show), or the first read failed (show it, with a way to retry).
  if (liveView === null && error === null) return null;
  const hasControls = liveView !== null && live;

  return (
    <span
      data-testid="live-chip"
      // On a phone the live controls take a row of their own, under the slide controls.
      className={
        liveView === null
          ? 'inline-flex shrink-0 items-center gap-2'
          : `inline-flex max-w-full shrink-0 flex-wrap items-center gap-2 ${live && !compact ? 'max-md:order-last max-md:w-full max-[22.5rem]:gap-1' : ''}`
      }
    >
      {/* While there are controls the error comes after them, so they draw it. */}
      <LiveStatus deckTitle={deckTitle} compact={compact} hideError={hasControls} />
      {hasControls && (
        <LiveControls
          deckTitle={deckTitle}
          joinBar={joinBar}
          captionsChoice={captionsChoice}
          compact={compact}
        />
      )}
    </span>
  );
}

// The chip's status: Go live, or the code and the joined count, Retry after a failed first read, and the words a screen
// reader hears. It has no box of its own: whoever draws it lays its elements out.
export function LiveStatus({
  deckTitle,
  compact = false,
  hideError = false,
}: {
  deckTitle: string;
  compact?: boolean;
  hideError?: boolean;
}) {
  const session = useLiveSessionContext();
  const { live, liveView, error } = session;
  const announcement = useAnnouncement(live, liveView !== null);
  const BUTTON = compact ? COMPACT_BUTTON : FULL_BUTTON;
  const shownError = !hideError && error && <LiveError message={error} />;

  if (liveView === null) {
    if (error === null) return null;
    return (
      <>
        {shownError}
        <button
          type="button"
          data-testid="live-chip-retry"
          aria-label={`Retry reading the live session for ${deckTitle}`}
          className={neutral(BUTTON)}
          onClick={() => void session.retry()}
        >
          Retry
        </button>
      </>
    );
  }
  const wideOnly = compact ? 'hidden min-[1500px]:inline' : 'max-md:hidden';

  return (
    <>
      <span role="status" className="sr-only" data-testid="live-chip-announcement">
        {announcement}
      </span>
      {live ? (
        <span
          role="group"
          aria-label={`Live, code ${liveView.codeLabel}`}
          className={`inline-flex items-center gap-2 rounded-md bg-ok/25 px-2.5 text-xs font-semibold text-ok-soft ${compact ? 'py-1.5' : 'h-9 sideways:h-12 max-md:h-12 max-md:gap-1.5 max-md:px-2 max-md:leading-tight'}`}
        >
          <i aria-hidden="true" className="size-[7px] rounded-full bg-ok-soft" />
          {/* On a phone the word and the dot between go, and the count sits under the code. */}
          <span aria-hidden="true" className={wideOnly}>
            Live
          </span>
          <span className={compact ? 'contents' : 'contents max-md:flex max-md:flex-col'}>
            <b data-testid="live-chip-code" className="font-mono font-medium text-white">
              {liveView.codeLabel}
            </b>
            <span aria-hidden="true" className={wideOnly}>
              ·
            </span>
            <span data-testid="live-chip-count">{session.joinedCount} joined</span>
          </span>
        </span>
      ) : (
        <button
          type="button"
          data-testid="live-chip-go-live"
          aria-label={`Go live for ${deckTitle}`}
          className={`${BUTTON} bg-accent text-white hover:bg-accent-dark`}
          onClick={() => void session.goLive()}
        >
          Go live
        </button>
      )}
      {shownError}
    </>
  );
}

// The controls of a live session: the join bar, the captions and their language, and End. Nothing but the error while
// the deck is not live. It has no box of its own, like LiveStatus. captionsChoice comes from useCaptionsChoice, called
// by a component that stays on the page while this one may not.
export function LiveControls({
  deckTitle,
  joinBar,
  captionsChoice,
  compact = false,
  hideError = false,
}: {
  deckTitle: string;
  joinBar?: boolean;
  captionsChoice: CaptionsChoice;
  compact?: boolean;
  hideError?: boolean;
}) {
  const narrow = useNarrowViewport();
  const BUTTON = compact ? COMPACT_BUTTON : FULL_BUTTON;
  const NEUTRAL = neutral(BUTTON);
  const session = useLiveSessionContext();
  const { live, liveView, error } = session;
  const shownError = !hideError && error && <LiveError message={error} />;
  if (liveView === null || !live) return <>{shownError}</>;
  const pressed = joinBar ?? liveView.joinBar;
  const captionsPressed = captionsChoice.pressed;
  const spoken = captionsPressed ? liveView.screenCaptions.language : null;

  return (
    <>
      <button
        type="button"
        data-testid="live-chip-join-bar"
        aria-label={`Join bar for ${deckTitle}`}
        aria-pressed={pressed}
        className={`${NEUTRAL} ${compact ? '' : 'max-md:w-12 max-md:leading-tight'} ${pressed ? 'outline-2 -outline-offset-2 outline-white/60' : ''}`}
        onClick={() => void session.setJoinBar(!pressed)}
      >
        Join bar
      </button>
      <button
        type="button"
        data-testid={CAPTIONS_TEST_IDS.liveChipToggle}
        aria-label={`Captions for ${deckTitle}`}
        title="Captions"
        aria-pressed={captionsPressed}
        className={`${NEUTRAL} ${captionsPressed ? 'outline-2 -outline-offset-2 outline-white/60' : ''}`}
        onClick={() => captionsChoice.choose(!captionsPressed)}
      >
        {compact || narrow ? 'CC' : 'Captions'}
      </button>
      {captionsPressed && liveView.screenCaptions.languages.length > 0 && (
        // A language's name can be long, so a phone shows its short label and lays the list, unseen, over it.
        <span
          className={
            compact
              ? 'contents'
              : 'contents max-md:relative max-md:grid max-md:size-12 max-md:shrink-0 max-md:place-items-center max-md:rounded-md max-md:bg-white/10 max-md:text-center max-md:text-xs max-md:leading-tight max-md:font-semibold max-md:text-white max-md:has-focus-visible:outline-2 max-md:has-focus-visible:outline-[#93a8ff]'
          }
        >
          {!compact && (
            <span aria-hidden="true" className="hidden max-md:block">
              {spoken ? (languageOf(spoken)?.short ?? spoken) : 'As spoken'}
            </span>
          )}
          <select
            data-testid={CAPTIONS_TEST_IDS.liveChipLanguage}
            aria-label={`Big screen captions language for ${deckTitle}`}
            title="Big screen captions language"
            value={spoken ?? ''}
            className={`${NEUTRAL} appearance-none ${compact ? '' : 'max-md:absolute max-md:inset-0 max-md:w-full max-md:opacity-0'}`}
            onChange={(event) => void session.setCaptionsLanguage(event.target.value || null)}
          >
            <option value="" className="text-ink">
              As spoken
            </option>
            {liveView.screenCaptions.languages.map((code) => (
              <option key={code} value={code} className="text-ink">
                {languageOf(code)?.name ?? code}
              </option>
            ))}
          </select>
        </span>
      )}
      <button
        type="button"
        data-testid="live-chip-end"
        aria-label={`End live session for ${deckTitle}`}
        className={`${BUTTON} bg-bad/30 text-bad-soft hover:bg-bad/40`}
        onClick={() => void session.end()}
      >
        End
      </button>
      {shownError}
    </>
  );
}

export interface CaptionsChoice {
  pressed: boolean;
  choose(on: boolean): void;
}

// One pressed value for Captions: the page's look (or the session's view) is the truth. A change made here shows at
// once, but only until the look is read again: any refresh wins, even one that carries the value from before the
// change (another window changed it back), so a change from another window shows.
export function useCaptionsChoice(captions?: boolean, captionsRead?: object): CaptionsChoice {
  const session = useLiveSessionContext();
  const { liveView } = session;
  const captionsBase = captions ?? liveView?.captions ?? false;
  const readToken = captionsRead ?? liveView;
  const [made, setMade] = useState<{ on: boolean; read: unknown } | null>(null);
  if (made !== null && made.read !== readToken) setMade(null);
  return {
    pressed: made !== null && made.read === readToken ? made.on : captionsBase,
    choose: (on) => {
      void session.setCaptions(on).then((changed) => {
        if (changed) setMade({ on, read: readToken });
      });
    },
  };
}

function neutral(button: string): string {
  return `${button} bg-white/10 text-white hover:bg-white/15`;
}

export function LiveError({ message }: { message: string }) {
  return (
    <span data-testid="live-chip-error" role="alert" className="text-xs text-bad-soft">
      {message}
    </span>
  );
}

// A phone-width viewport, where the live player bar has no room for the Captions word: the toggle shows CC (its
// accessible name stays Captions for the deck). Tracks the viewport, so a rotated phone follows.
const NARROW_QUERY = '(max-width: 480px)';
function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return narrow;
}

// The words a screen reader hears, only when the session goes live or ends. The joined count is never announced.
function useAnnouncement(live: boolean, known: boolean): string {
  const [message, setMessage] = useState('');
  const previous = useRef<boolean | null>(null);
  useEffect(() => {
    if (!known) return;
    if (previous.current !== null && previous.current !== live) {
      setMessage(live ? 'You are live' : 'Live session ended');
    }
    previous.current = live;
  }, [live, known]);
  return message;
}
