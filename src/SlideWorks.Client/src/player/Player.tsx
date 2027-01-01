import type { ReactNode } from 'react';
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { DeckPlayView } from '../api/types';
import { CountdownSourceProvider } from '../countdown/CountdownSource';
import { CountdownSound } from '../countdown/player/CountdownSound';
import { countdownKeyAt, useOwnCountdown } from '../countdown/player/useOwnCountdown';
import type { Countdown, CountdownCommand } from '../countdown/types';
import { openFeedbackCounts } from '../feedback/openFeedbackCounts';
import { useFeedback } from '../feedback/useFeedback';
import { PortraitHint } from '../guest/landscape/PortraitHint';
import { useLiveDrive } from '../live/useLiveDrive';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import { deepDivesOf } from '../look/deepDivesOf';
import { KeysDialog, TypedSlide, type KeyRow } from '../presentation/KeysHelp';
import { nextPosition, previousPosition } from '../presentation/navigate';
import { usePhone } from '../platform/usePhone';
import { usePresenterTablet } from '../presentation/presenter/presenterLayout';
import type { PresentationUpdate } from '../presentation/types';
import { useJoin } from '../slides/JoinContext';
import type { SlideDeck } from '../slides/slots';
import { useOwnWheel } from '../wheel/player/useOwnWheel';
import { WHEEL_FAILED } from '../wheel/presenter/useWheelCommands';
import type { Wheel, WheelCommand } from '../wheel/types';
import { WheelSourceProvider, type WheelSource } from '../wheel/WheelSource';
import { BackToDeckLink } from './BackToDeckLink';
import { Blackout } from './Blackout';
import { FeedbackButton } from './FeedbackButton';
import { FeedbackPanel } from './FeedbackPanel';
import { FIRST_POSITION, type PlayerPosition } from './parseHash';
import { PlayerControls } from './PlayerControls';
import { PlayerStage } from './PlayerStage';
import { usePlayerKeys } from './usePlayerKeys';
import { usePlayerNavigation } from './usePlayerNavigation';

function subscribeFullscreen(onChange: () => void): () => void {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
}

function isFullscreen(): boolean {
  return document.fullscreenElement !== null;
}

// What audience mode gives the player (P8): the presentation it follows. position is the last state's slide and step
// (null before the first), live says whether it is being followed now, and driven that a presenter or phone is
// connected, so the player's own controls, clicks and swipes do nothing. send moves the presentation (D4).
export type AudienceControl = {
  position: PlayerPosition | null;
  live: boolean;
  driven: boolean;
  black: boolean;
  skipDeepDives: boolean;
  send(update: PresentationUpdate): void;
  // The presentation's countdown: undefined while not joined, null when there is none (SW-614 C5).
  countdown?: Countdown | null;
  // The owner's live player only: false while it draws a slide the hub hasn't answered for.
  settled?: boolean;
  setCountdown?(command: CountdownCommand, key: string): void;
  // Says whether this window can play the chime (SW-614 C7). Left out while the connection has not joined.
  reportCountdownSound?(blocked: boolean): void;
  // The wheel of the presentation's slide (SW-623 C7): undefined while not joined, null when it isn't a wheel.
  wheel?: Wheel | null;
  setWheel?(command: WheelCommand, key: string, index?: number): void;
  // The owner's live player only: the newest position asked for and not yet answered, so a move is computed from it
  // and not from the last state (two presses inside one round trip are two moves), or null when there is none.
  latest?(): PlayerPosition | null;
  // The owner's live player only: the connection is down, so moves wait for it and nothing moves that the room can't see.
  frozen?: boolean;
  // The owner's live player only: the first join has taken a while, so a notice says the player is connecting.
  connecting?: boolean;
  // The owner's live player only: the connection dropped after the player had joined.
  reconnecting?: boolean;
};

function noop() {}

// The keys that work here now, for the ? panel.
function playerKeys(can: {
  fullscreen: boolean;
  black: boolean;
  presenterView: boolean;
  countdown: boolean;
  wheel: boolean;
}): KeyRow[] {
  const rows: (KeyRow | false)[] = [
    ['→ · Page Down · Space', 'Next'],
    ['← · Page Up · Shift+Space', 'Previous'],
    ['Home · End', 'First or last slide'],
    ['Number, then Enter', 'Go to that slide'],
    can.fullscreen && ['F', 'Fullscreen'],
    can.black && ['B · .', 'Black screen'],
    can.presenterView && ['P', 'Presenter view'],
    can.countdown && ['C', 'Start or pause the countdown'],
    can.wheel && ['W', 'Spin the wheel'],
    ['?', 'This list'],
  ];
  return rows.filter((row) => row !== false);
}

// The deck player (K12): the scaled 1920×1080 stage over its control bar,
// driven by keys, clicks, swipes and the `#slide.step` hash.
export function Player({
  deck,
  audience,
  notice,
}: {
  deck: DeckPlayView;
  audience?: AudienceControl;
  // A message over the stage, inside the element that goes fullscreen.
  notice?: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  // A wheel has no step for someone who can't spin it (SW-623 C10): Next goes past it.
  const passesWheels = !deck.isOwner && !audience;
  const stepCounts = useMemo(
    () => deck.slides.map((slide) => (passesWheels && slide.wheel ? 0 : slide.steps)),
    [deck.slides, passesWheels],
  );
  // What every slide knows about the deck, with the look from the play view.
  const slideDeck = useMemo<SlideDeck>(
    () => ({
      title: deck.title,
      author: deck.author,
      parts: deck.parts,
      look: deck.look,
      deepDives: deepDivesOf(deck.slides),
    }),
    [deck.title, deck.author, deck.parts, deck.look, deck.slides],
  );
  // The owner's player while live (SW-5 D18): one more presenter-role client of the presentation, so it follows the
  // state like the audience window and publishes only the user's own moves.
  const session = useLiveSessionContext();
  const live = session.live;
  const ownPosition = useRef<PlayerPosition>(FIRST_POSITION);
  // The moves the live drive waits for an answer to: onto a quiz or a wheel, and the step that spins a wheel.
  const waits = useCallback(
    (from: PlayerPosition, to: PlayerPosition) => {
      const layout = deck.slides[to.slide - 1]?.layout;
      if (from.slide !== to.slide) return layout === 'quiz' || layout === 'wheel';
      return layout === 'wheel' && from.step === 0 && to.step === 1;
    },
    [deck.slides],
  );
  const hasTimer = deck.slides.some((slide) => slide.timer !== undefined);
  const opens = hasTimer || deck.slides.some((slide) => slide.layout === 'wheel');
  const liveDrive = useLiveDrive(
    deck.id,
    live && !audience,
    ownPosition,
    session.reportError,
    waits,
    opens,
    session.clearError,
  );
  const control = audience ?? liveDrive;
  // The owner's player with no live session and following nothing counts and spins by itself (SW-614 C7, SW-623 C10).
  // The join knows that a deck is live before the live session has answered, so nothing runs here that the room's own
  // would take over.
  const join = useJoin();
  const roomLive = live || join?.live === true;
  const alone = deck.isOwner && !audience && !roomLive;
  const { reportError, clearError } = session;
  const spinFailed = useCallback(() => reportError(WHEEL_FAILED), [reportError]);
  const spinAnswered = useCallback(() => clearError(WHEEL_FAILED), [clearError]);
  const ownWheel = useOwnWheel(deck.id, deck.slides, alone, spinFailed, spinAnswered);
  const navigation = usePlayerNavigation(
    stepCounts,
    control?.position ? { position: control.position, live: control.live } : null,
    ownWheel?.entryStep,
  );
  const { position, spun } = navigation;
  // A layout effect, so it runs before the live drive reads this on the same commit. A plain effect runs after that
  // read, and a move made as the join landed would be published as the position from before it.
  // It reads it for the opening move, and going live forgets the rehearsal's picks: a wheel is come to at step 0 (SW-623
  // C4). Saying the rehearsal's step 1 would make a Next inside a second of it read as the same move sent again.
  useLayoutEffect(() => {
    const onWheel = deck.slides[position.slide - 1]?.wheel !== undefined;
    ownPosition.current = onWheel ? { slide: position.slide, step: 0 } : position;
  }, [position, deck.slides]);
  const forgetFailedSpins = ownWheel?.moved;
  useLayoutEffect(() => {
    forgetFailedSpins?.();
  }, [position.slide, forgetFailedSpins]);
  const deepDives = useMemo(
    () => new Set(slideDeck.deepDives.map((dive) => dive.number)),
    [slideDeck.deepDives],
  );
  // While live, every move is the presentation's: the keys and the control bar ask for it and render the answer.
  const moves = useMemo(() => {
    if (control?.frozen) return { next: noop, previous: noop, first: noop, last: noop, jump: noop };
    if (!control?.live) {
      if (!ownWheel) return navigation;
      // Next from step 0 of a wheel spins it, and takes its step when the server has answered.
      const next = () => {
        const { slide, step } = position;
        const spin = step === 0 ? ownWheel.next(slide) : null;
        if (spin === 'leave') navigation.leave();
        else if (spin) void spin.then((taken) => taken && spun(slide));
        else navigation.next();
      };
      return { ...navigation, next };
    }
    const { black, skipDeepDives, send, latest } = control;
    // From the newest position asked for, so a press inside the last one's round trip goes on from it.
    const from = () => latest?.() ?? position;
    const go = (to: PlayerPosition) => {
      // At the end of the deck, or with only skipped deep dives ahead, there is nothing to send.
      const now = from();
      if (to.slide === now.slide && to.step === now.step) return;
      send({ ...to, black, skipDeepDives });
    };
    return {
      next: () => go(nextPosition(from(), stepCounts, deepDives, skipDeepDives)),
      previous: () => go(previousPosition(from(), stepCounts, deepDives, skipDeepDives)),
      first: () => go({ slide: 1, step: 0 }),
      last: () => go({ slide: Math.max(stepCounts.length, 1), step: 0 }),
      jump: (n: number) => {
        if (n >= 1 && n <= stepCounts.length) go({ slide: n, step: 0 });
      },
    };
  }, [control, navigation, position, stepCounts, deepDives, ownWheel, spun]);
  const { next, previous, first, last, jump } = moves;
  // B or . in the audience window or the owner's live player blacks the room out and brings it back, as it does in the
  // presenter window, so a screen left black by a window that has gone can be brought back. It keeps the position the
  // presentation is at, so it never moves the room.
  const black = useMemo(() => {
    if (!control?.live || control.frozen) return undefined;
    const { send, latest, skipDeepDives } = control;
    return () => send({ ...(latest?.() ?? position), black: !control.black, skipDeepDives });
  }, [control, position]);
  const driven = audience?.driven ?? false;
  const countdown = control?.countdown;
  const settled = control?.settled ?? true;
  const own = useOwnCountdown(
    deck.slides,
    position,
    alone,
    // An audience window that is still joining has no position yet, and may turn out to be refused.
    roomLive || Boolean(audience?.position),
  );
  const serverSource = useMemo(
    () => (countdown === undefined ? undefined : { countdown, settled }),
    [countdown, settled],
  );
  const countdownSource = own?.source ?? serverSource;
  // C: on the player's own countdown, or the presentation's while a press would reach it. Left out, it does nothing.
  const countdownToggle = useMemo(() => {
    if (!hasTimer) return undefined;
    if (own) return own.press;
    if (!control?.setCountdown || !control.live || control.frozen) return undefined;
    const { setCountdown } = control;
    return () => {
      const request = countdownKeyAt(
        control.countdown,
        deck.slides,
        position.slide,
        performance.now(),
      );
      if (request) setCountdown(request.command, request.key);
    };
  }, [hasTimer, own, control, deck.slides, position.slide]);

  // W or a click on the player's own wheel.
  const spinOwn = useMemo(() => {
    if (!ownWheel) return undefined;
    const { slide } = position;
    return () => void ownWheel.spin(slide).then((done) => done && spun(slide));
  }, [ownWheel, position, spun]);
  // And on the presentation's, while a press would reach it.
  const spinRoom = useMemo(() => {
    if (!control?.setWheel || !control.live || control.frozen) return undefined;
    const { setWheel, wheel } = control;
    return () => {
      if (wheel?.key) setWheel('spin', wheel.key);
    };
  }, [control]);
  const hasWheel = deck.slides.some((slide) => slide.wheel !== undefined);
  const wheelSpin = hasWheel ? (spinOwn ?? spinRoom) : undefined;
  // What a wheel slide draws. A click on it spins wherever W would, whoever else is connected.
  const roomWheel = control?.wheel;
  const wheelSource = useMemo<WheelSource | undefined>(() => {
    if (ownWheel) return { wheel: ownWheel.wheelAt(position.slide), spin: spinOwn };
    if (roomWheel === undefined) return undefined;
    return { wheel: roomWheel, spin: spinRoom };
  }, [ownWheel, position.slide, spinOwn, roomWheel, spinRoom]);

  const fullscreen = useSyncExternalStore(subscribeFullscreen, isFullscreen);
  const toggleFullscreen = useCallback(() => {
    // The browser may refuse (an iframe without allowfullscreen, a permissions
    // policy); the player stays as it is, with no unhandled rejection. Without
    // the API (iPhone Safari) the F key does nothing, as there's no button.
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else root.current?.requestFullscreen().catch(() => {});
  }, []);

  // P, for the owner outside the audience window: as the deck page's Presenter view, the audience window opens in the
  // same key press that goes to the presenter window, so the popup blocker lets it through. A phone goes on to the
  // remote from there, so it opens no audience window, and a tablet opens none either.
  const phone = usePhone();
  const tablet = usePresenterTablet() !== null;
  const touch = phone || tablet;
  const navigate = useNavigate();
  const canPresent = deck.isOwner && !audience;
  const presenterView = useMemo(() => {
    if (!canPresent) return undefined;
    return () => {
      if (!touch) window.open(`/d/${deck.id}/${deck.slug}?present`, `sw-audience-${deck.id}`);
      void navigate(`/decks/${deck.id}/present`);
    };
  }, [canPresent, deck.id, deck.slug, navigate, touch]);
  const [keysShown, setKeysShown] = useState(false);
  const help = useCallback(() => setKeysShown(true), []);

  const keyActions = useMemo(
    () => ({
      next,
      previous,
      first,
      last,
      jump,
      help,
      presenterView,
      fullscreen: toggleFullscreen,
      black,
      countdown: countdownToggle,
      wheel: wheelSpin,
    }),
    [
      next,
      previous,
      first,
      last,
      jump,
      help,
      presenterView,
      toggleFullscreen,
      black,
      countdownToggle,
      wheelSpin,
    ],
  );
  const typed = usePlayerKeys(keyActions, position.slide);

  // Never in the audience window or in fullscreen, where the room sees the bar. Someone with only the link has no
  // deck page, so gets nothing.
  const backTo = deck.isOwner ? 'deck' : deck.sharedWithMe ? 'decks' : null;
  const back = backTo && !audience && !fullscreen && (
    <BackToDeckLink deckId={deck.id} slide={position.slide} to={backTo} />
  );

  // The guests' turn-sideways hint, for a phone that holds the player itself: never the room's window (?present), even
  // one that doesn't follow the talk.
  const audienceWindow = new URLSearchParams(useLocation().search).has('present');
  const turnHint = phone && !audience && !audienceWindow;

  // The reviewer's feedback (SW-2070 D2), for someone who can comment and isn't the owner, who has the deck page for it.
  // It belongs to the time before a talk, never to the talk: while the deck is live, in the audience window and in
  // fullscreen there is no button and no panel, and nothing is read or listened to. A viewer's roomLive is the play
  // view's join.live, which the page re-reads on liveChanged. After a talk the panel is closed again.
  const canGiveFeedback =
    deck.canComment && !deck.isOwner && !roomLive && !audience && !audienceWindow && !fullscreen;
  const feedback = useFeedback(canGiveFeedback ? deck.id : null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  if (feedbackOpen && roomLive) setFeedbackOpen(false);
  const feedbackShown = canGiveFeedback && feedbackOpen;
  const feedbackPanelId = useId();
  const nextButton = useRef<HTMLButtonElement>(null);

  return (
    <section
      ref={root}
      data-testid="player"
      data-driving={liveDrive?.live ? 'true' : undefined}
      aria-label={deck.title}
      className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#05070d]"
    >
      {/* The stage column and, never over it, the feedback panel: beside it where there is room, else under the control
          bar, where this row takes no part in the layout. */}
      <div className="contents beside:flex beside:min-h-0 beside:flex-1">
        {/* One relative box for the stage and its cover, so the black screen covers the slide and never the control bar. */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <CountdownSourceProvider source={countdownSource}>
            <WheelSourceProvider source={wheelSource}>
              <PlayerStage
                deck={deck}
                slideDeck={slideDeck}
                position={position}
                onNext={driven ? noop : next}
                onPrevious={driven ? noop : previous}
              />
            </WheelSourceProvider>
          </CountdownSourceProvider>
          {/* Over the stage's black margin and no part of it, so the slide stays in the middle and a tap here moves
              nothing. With large text it reaches over the slide, so its ground is solid. It is put off where the bar or
              the slide is for the room. Closing it sends the focus to Next. */}
          {turnHint && (
            <div
              className="absolute inset-x-2 top-2 rounded-[10px] bg-[#05070d] print:hidden"
              onClick={(event) => {
                if ((event.target as Element).closest('button')) nextButton.current?.focus();
              }}
            >
              <PortraitHint putOff={fullscreen || control?.black || feedbackShown} />
            </div>
          )}
          <TypedSlide digits={typed} className="absolute inset-x-0 top-3" />
          {/* The audience window and the owner's live player both show the room's black screen. */}
          {control?.black && <Blackout />}
          {/* Only in an audience window with no presenter or phone left to bring the slide back. */}
          {audience && audience.black && audience.live && !driven && (
            <p
              data-testid="blackout-hint"
              role="status"
              className="absolute inset-x-0 bottom-3 px-4 text-center font-sans text-sm text-white/80"
            >
              {touch ? (
                <>
                  Black screen{' '}
                  <button
                    type="button"
                    className="tap ml-2 rounded-panel border border-white/40 px-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-white"
                    onClick={black}
                  >
                    Bring the slide back
                  </button>
                </>
              ) : (
                'Black screen · B to bring the slide back'
              )}
            </p>
          )}
        </div>
        {feedbackShown && (
          <FeedbackPanel id={feedbackPanelId} feedback={feedback} slide={position.slide} />
        )}
      </div>
      {!driven && (
        <PlayerControls
          deckTitle={deck.title}
          position={position}
          total={deck.slides.length}
          steps={stepCounts[position.slide - 1] ?? 0}
          canFullscreen={document.fullscreenEnabled}
          fullscreen={fullscreen}
          onPrevious={previous}
          onNext={next}
          onFullscreen={toggleFullscreen}
          joinBar={deck.look.joinBar}
          liveChip={!audience}
          owner={canPresent}
          leading={back}
          trailing={
            canGiveFeedback && (
              <FeedbackButton
                count={openFeedbackCounts(feedback.slides).get(position.slide)?.open ?? 0}
                open={feedbackOpen}
                panelId={feedbackPanelId}
                onToggle={() => setFeedbackOpen((open) => !open)}
              />
            )
          }
          nextRef={nextButton}
        />
      )}
      {control?.connecting && !audience && (
        <p
          data-testid="player-connecting"
          role="status"
          className="absolute inset-x-0 top-0 bg-[#b4580b] px-4 py-2 text-center text-sm text-white"
        >
          Connecting · the room won't follow your moves until it's done
        </p>
      )}
      {control?.reconnecting && !audience && (
        <p
          data-testid="player-reconnecting"
          role="status"
          className="absolute inset-x-0 top-0 bg-[#b4580b] px-4 py-2 text-center text-sm text-white"
        >
          Reconnecting · the room won't follow your moves until it's back
        </p>
      )}
      {/* The big screen's chime (SW-614 C7): never a phone's. Counting alone, a deck an edit took the last timer from
          shows no countdown anywhere, so it chimes for none. */}
      {deck.isOwner && !phone && (
        <CountdownSound
          countdown={own && !hasTimer ? undefined : countdownSource?.countdown}
          deckHasChime={deck.slides.some((slide) => slide.timer?.chime)}
          alone={own !== undefined}
          report={control?.reportCountdownSound}
        />
      )}
      {notice}
      {keysShown && (
        <KeysDialog
          rows={playerKeys({
            fullscreen: document.fullscreenEnabled,
            black: black !== undefined,
            presenterView: canPresent,
            countdown: countdownToggle !== undefined,
            wheel: wheelSpin !== undefined,
          })}
          onClose={() => setKeysShown(false)}
        />
      )}
    </section>
  );
}
