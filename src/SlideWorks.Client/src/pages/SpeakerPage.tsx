import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import { getPresenterView } from '../api/presenter';
import type { LookChangeRequest, PresenterView } from '../api/types';
import {
  nextPosition,
  nextPreview,
  previousPosition,
  type Position,
} from '../presentation/navigate';
import type { PresentationState, PresentationUpdate } from '../presentation/types';
import { usePresentation, type Presentation } from '../presentation/usePresentation';
import { CountdownStrip } from '../countdown/remote/CountdownStrip';
import type { CountdownCommand } from '../countdown/types';
import { WHEEL_FAILED } from '../wheel/presenter/useWheelCommands';
import { WheelStrip } from '../wheel/remote/WheelStrip';
import type { WheelCommand } from '../wheel/types';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import { useDeckRealtime } from '../realtime/useDeckRealtime';
import { useReReadOnJoin } from '../realtime/useReReadOnJoin';
import { HandOutStrip } from '../deckFiles/handout/HandOutStrip';
import { JoinProvider } from '../slides/JoinContext';
import { SlidesSheet } from '../remote/SlidesSheet';
import { OpenResponseControlLive } from '../openResponses/presenter/OpenResponseControlLive';
import { SpeakerOpenStrip } from '../openResponses/presenter/SpeakerOpenStrip';
import { PollControlLive } from '../polls/presenter/PollControlLive';
import { PollStrip } from '../polls/presenter/PollStrip';
import { QuizShowProvider } from '../quiz/presenter/QuizShow';
import { QaControlLive } from '../qa/presenter/QaControlLive';
import { QaStrip } from '../qa/presenter/QaStrip';
import { AskSheet } from '../quickPolls/remote/AskSheet';
import { QuickPollStrip } from '../quickPolls/remote/QuickPollStrip';
import { useAskSheet } from '../quickPolls/remote/useAskSheet';
import { useQuickPoll } from '../quickPolls/useQuickPoll';
import { ActionRow } from '../remote/speaker/ActionRow';
import { deviceLabel } from '../presentation/deviceLabel';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { ControlBanner } from '../remote/speaker/ControlBanner';
import { NotYours } from '../remote/NotYours';
import { clientId } from '../presentation/usePresentation';
import { NavButtons } from '../remote/speaker/NavButtons';
import { NextRow, nextLabel } from '../remote/speaker/NextRow';
import { NowSlide } from '../remote/speaker/NowSlide';
import { FoldSwitchBar, useFoldChange } from '../presentation/FoldSwitchBar';
import { PresenterWindowNote } from '../remote/speaker/PresenterWindowNote';
import { SpeakerNotes } from '../remote/speaker/SpeakerNotes';
import { StatusBar } from '../remote/speaker/StatusBar';
import { StripRow } from '../remote/speaker/StripFold';
import { useWakeLock } from '../remote/speaker/useWakeLock';

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: PresenterView }
  | { kind: 'notYours' }
  | { kind: 'failed'; message: string };

const TAKE_FAILED = "Couldn't take control. Try again.";
const SEND_FAILED = "That didn't reach the talk, so nothing changed. Try again.";
const REFRESH_FAILED = "Couldn't load the deck's latest changes.";
const JOIN_BAR_FAILED = "Couldn't change the join code on the screen. Try again.";

// Dark across the whole screen, with the content kept to a phone's width.
const PAGE_CLASS =
  'flex h-dvh w-full flex-col bg-slate-950 px-[max(0px,calc(50%-14rem))] text-slate-100';
// Held sideways, or on a wide touch screen, the slide takes the left half and the notes and buttons the right, across
// the whole screen.
const SIDEWAYS_CLASS =
  'sideways:grid pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:grid sideways:grid-cols-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:grid-cols-2 sideways:grid-rows-[auto_minmax(0,1fr)_auto] pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:grid-rows-[auto_minmax(0,1fr)_auto] sideways:px-0 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:px-0';

// Where the right column's strips and notes start there: at the top of the screen, or right under the banner.
const NOTES_FROM_TOP =
  'sideways:row-span-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-span-2 sideways:row-start-1 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-start-1';
const NOTES_UNDER_BANNER =
  'sideways:row-start-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-start-2';

// On a short touch screen the space between the parts closes up, so two lines of notes stay in view with two strips
// folded at 320x568. No button gets smaller.

// /remote/:id, the phone's speaker mode (P8): signed in, with no Shell chrome. One request (P3) for the deck and its
// notes, and the presentation (P6) joined as a phone. The slide comes first, the notes underneath (D6), then Next and
// Previous, Slides, Skip deep dives and Blackout, and Join code while the deck is live (SW-609). Every button sends a
// position worked out by navigate.ts (P5) and renders what the server sends back; nothing moves locally (D4).
export function SpeakerPage() {
  const { id = '' } = useParams();
  // Once per page: a new label would rejoin the presentation.
  const [label] = useState(() => deviceLabel(navigator.userAgent, 'Phone'));
  const presentation = usePresentation(id, 'phone', label);
  const unfolded = useFoldChange('window');

  // A tap on the pick page's card takes control (D39). Its navigation state is read once for this mount, then cleared with
  // a replace, so a reload or a back-navigation to this URL doesn't take it again.
  const location = useLocation();
  const navigate = useNavigate();
  const takeOnJoin = useRef<string | null>(
    (location.state as { takeControl?: boolean } | null)?.takeControl === true ? id : null,
  );
  useEffect(() => {
    if ((location.state as { takeControl?: boolean } | null)?.takeControl !== true) return;
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: null,
    });
  }, [location, navigate]);
  // Once, on the first successful join: a rejoin after a reconnect keeps what the hub says, and a failed take leaves the
  // banner (if another phone holds control) to take it by hand.
  useEffect(() => {
    if (presentation.status !== 'live' || takeOnJoin.current !== id) return;
    takeOnJoin.current = null;
    presentation.takeControl().catch(() => undefined);
  }, [id, presentation]);
  const [result, setResult] = useState<{ id: string; load: Load } | null>(null);
  const load: Load = result?.id === id ? result.load : { kind: 'loading' };
  // The last re-read failed: the talk stays on screen, with a message.
  const [refreshFailed, setRefreshFailed] = useState(false);

  // The deck going live or ending elsewhere (the presenter window's chip) changes its join slide's state, and a change
  // to the deck (its join bar turned on or off, here or on the laptop, or a file handed out) changes what is shown, so
  // the view is read again, as it is after every join of the deck's events. A failed re-read keeps the talk on screen
  // and says so; the next one that works clears the message.
  // Latest wins: two changes close together must not leave the older answer on screen.
  const latest = useRef(0);
  const read = useCallback(() => {
    const seq = ++latest.current;
    return getPresenterView(id).then(
      (view) => {
        if (seq !== latest.current) return;
        setRefreshFailed(false);
        setResult({ id, load: { kind: 'loaded', view } });
      },
      (error: unknown) => {
        if (seq !== latest.current) return;
        setRefreshFailed(true);
        const failed: Load =
          error instanceof ApiError && error.status === 404
            ? { kind: 'notYours' }
            : {
                kind: 'failed',
                message: error instanceof ApiError ? error.message : "Can't reach SlideWorks.",
              };
        setResult((current) =>
          current?.id === id && current.load.kind === 'loaded' ? current : { id, load: failed },
        );
      },
    );
  }, [id]);
  const onJoined = useReReadOnJoin(read, latest);
  useDeckRealtime(id, () => void read(), onJoined);

  useWakeLock(presentation.status === 'live');

  if (load.kind === 'notYours' || presentation.status === 'refused') {
    return (
      <main data-testid="speaker-page" data-deck-id={id} className={PAGE_CLASS}>
        <NotYours deckId={id} testId="speaker-not-yours" className="m-auto px-6 text-base" />
      </main>
    );
  }
  if (load.kind === 'failed') {
    return (
      <main data-testid="speaker-page" data-deck-id={id} className={PAGE_CLASS}>
        <div className="m-auto grid gap-3 px-6 text-center">
          <p data-testid="speaker-load-failed" role="alert">
            Couldn't load this talk. {load.message}
          </p>
          <button
            type="button"
            data-testid="speaker-load-retry"
            className="btn-primary"
            onClick={() => void read()}
          >
            Try loading the talk again
          </button>
        </div>
      </main>
    );
  }
  if (load.kind === 'loading' || presentation.state === null) {
    return (
      <main data-testid="speaker-page" data-deck-id={id} aria-busy className={PAGE_CLASS}>
        <p data-testid="speaker-connecting" role="status" className="m-auto text-slate-400">
          Joining the talk…
        </p>
      </main>
    );
  }
  // The phone is the owner's too, so a join slide on it shows the code and whether the deck is live (SW-5 D19).
  return (
    <JoinProvider deckId={load.view.id} join={load.view.join} owner>
      <PollControlLive
        deckId={id}
        slide={presentation.state.slide}
        layout={load.view.slides[presentation.state.slide - 1]?.layout}
      >
        <OpenResponseControlLive deckId={id} slide={presentation.state.slide}>
          <QaControlLive deckId={id} slide={presentation.state.slide}>
            <SpeakerMode
              id={id}
              view={load.view}
              state={presentation.state}
              presentation={presentation}
              refreshFailed={refreshFailed}
              unfolded={unfolded}
            />
          </QaControlLive>
        </OpenResponseControlLive>
      </PollControlLive>
    </JoinProvider>
  );
}

function SpeakerMode({
  id,
  view,
  state,
  presentation,
  refreshFailed,
  unfolded,
}: {
  id: string;
  unfolded: boolean;
  view: PresenterView;
  state: PresentationState;
  presentation: Presentation;
  refreshFailed: boolean;
}) {
  const { status, elapsedMs } = presentation;
  const live = status === 'live';
  // Another phone holds control (D41): this one is read-only, with a banner to take it back. Until the hub has said who
  // holds it, or while nobody does, nothing is held against this phone. A holder always has a name.
  const holder = presentation.control;
  const other = holder?.clientId != null && holder.clientId !== clientId() ? holder : null;
  const canDrive = live && other === null;
  const [sheetOpen, setSheetOpen] = useState(false);
  // Ask the room (SW-619 C7): the sheet goes once it can't start a poll, so a started one takes it away.
  const quick = useQuickPoll(id);
  const ask = useAskSheet(quick.off === null && canDrive);
  const { asking } = ask;
  // The strip's save form says why a save failed, beside its field.
  const [saveForm, setSaveForm] = useState(false);
  const askRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  const [error, setError] = useState('');
  // A quick poll's call starting is a new action: what failed before it must not stand in front of why it is refused.
  // Not one from the sheet, which shows its own refusal over the page: what failed behind it has not been seen yet.
  const [seenStarted, setSeenStarted] = useState(quick.started);
  if (seenStarted !== quick.started) {
    setSeenStarted(quick.started);
    if (!asking) setError('');
  }
  const slidesRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const reconnectingRef = useRef<HTMLDivElement>(null);
  const remoteRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  // The last element in the page that had focus, to tell a focus the page took away from one the speaker moved.
  const lastFocused = useRef<Element | null>(null);
  // Focus goes where the last action leaves the speaker: into the sheet when it opens, back to its button when it closes.
  const focusAfter = useRef<'sheet' | 'slides' | 'next' | null>(null);

  const stepCounts = useMemo(() => view.slides.map((slide) => slide.steps), [view.slides]);
  const deepDives = useMemo(
    () => new Set(view.slides.filter((slide) => slide.deepDive).map((slide) => slide.number)),
    [view.slides],
  );
  const pos: Position = { slide: state.slide, step: state.step };
  const skip = state.skipDeepDives;
  const preview = nextPreview(pos, stepCounts, deepDives, skip);
  const next = nextPosition(pos, stepCounts, deepDives, skip);
  const previous = previousPosition(pos, stepCounts, deepDives, skip);
  // The buttons' subjects, with the slide's headline as the slides sheet names it: "slide 9: The difference is…".
  const withHeadline = (words: string, slide: number) => {
    const headline = view.slides[slide - 1]?.headline;
    return headline ? `${words}: ${headline}` : words;
  };
  const previousLabel =
    previous === pos
      ? null
      : withHeadline(
          previous.slide === pos.slide && previous.step > 0
            ? `reveal ${previous.step} of ${stepCounts[pos.slide - 1]}`
            : `slide ${previous.slide}`,
          previous.slide,
        );
  const nextButtonLabel =
    preview.kind === 'end'
      ? null
      : withHeadline(nextLabel(view, preview, state.wheel ?? null), preview.slide);
  const shown = view.slides[state.slide - 1];
  const part = shown?.part ? (view.parts[shown.part - 1]?.name ?? null) : null;
  // The sheet is only open while live: a jump while reconnecting would go nowhere.
  const showSheet = sheetOpen && canDrive;

  // A modal dialog keeps everything but itself inert. One left open in the part the slides sheet hides (the questions
  // list, opened while the connection was lost) would stop the sheet; one left open as another phone takes control sits
  // in the disabled fieldset, so even its Close is off. Layout effects, so it is closed before anything takes the focus.
  const closeDialogs = () =>
    remoteRef.current
      ?.querySelectorAll<HTMLDialogElement>('dialog[open]')
      .forEach((dialog) => dialog.close());
  useLayoutEffect(() => {
    if (showSheet) closeDialogs();
  }, [showSheet]);

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === 'sheet') sheetRef.current?.querySelector('button')?.focus();
    else if (target === 'slides') slidesRef.current?.focus();
    else if (target === 'next') nextRef.current?.focus();
  }, [showSheet]);

  // When control moves to another phone, focus goes to Take control: the controls under the speaker's thumb are disabled.
  const holderId = other?.clientId ?? null;
  const focusTakeControl = () =>
    pageRef.current
      ?.querySelector<HTMLElement>(`[data-testid="${CAPTIONS_TEST_IDS.controlTakeControl}"]`)
      ?.focus();
  useLayoutEffect(() => {
    if (holderId !== null) closeDialogs();
  }, [holderId]);
  useEffect(() => {
    if (holderId !== null) focusTakeControl();
  }, [holderId]);

  // Back to the button once the sheet goes. Declared before the effect below, which would send a lost focus to Next.
  // With another phone in control, or the connection lost, the button is off and focus goes where those send it.
  useEffect(() => {
    const active = document.activeElement;
    if (wasAsking.current && !asking && canDrive && (active === null || active === document.body))
      askRef.current?.focus();
    wasAsking.current = asking;
  }, [asking, canDrive]);
  // When the focused control goes away or is disabled under the speaker (the end or start of the deck, a drop to
  // reconnecting, the sheet hiding or coming back with the connection), focus moves to what they can use now instead
  // of dropping to the page: into the sheet, to the reconnecting notice, or to whichever of Next and Previous works.
  useEffect(() => {
    const active = document.activeElement;
    // Behind the slides sheet the page is only hidden, so a focused control there is as good as gone.
    const gone = (element: Element) =>
      (element instanceof HTMLButtonElement && element.disabled) ||
      element.closest('[hidden]') !== null;
    const lost =
      active === document.body
        ? lastFocused.current !== null &&
          (!lastFocused.current.isConnected || gone(lastFocused.current))
        : active !== null && gone(active);
    if (!lost) return;
    const target = showSheet
      ? sheetRef.current?.querySelector('button')
      : !live
        ? reconnectingRef.current
        : nextButtonLabel !== null
          ? nextRef.current
          : previousLabel !== null
            ? previousRef.current
            : null;
    target?.focus();
  });

  const takeControl = () => {
    setError('');
    presentation.takeControl().catch(() => setError(TAKE_FAILED));
  };

  const send = (change: Partial<PresentationUpdate>) => {
    setError('');
    presentation
      .update({
        slide: state.slide,
        step: state.step,
        black: state.black,
        skipDeepDives: state.skipDeepDives,
        ...change,
      })
      .catch(() => setError(SEND_FAILED));
  };

  // The join bar is the deck's look, not the presentation's state, so it goes through the look's own request. The
  // button shows the new state once the deck's change comes back and the view is read again.
  const audience = useLiveSessionContext();
  const joinBarOn = view.look.joinBar;
  const toggleJoinBar = () => {
    setError('');
    const body: LookChangeRequest = { chrome: { joinBar: !joinBarOn } };
    api
      .put(`/api/decks/${encodeURIComponent(id)}/look`, body)
      .catch(() => setError(JOIN_BAR_FAILED));
  };

  // The open sheet and the open save form draw a quick poll's failure themselves.
  const quickError = asking || saveForm ? null : quick.error;

  const onTimerTap = () => {
    if (!canDrive) return;
    setError('');
    presentation
      .timer(state.timer.state === 'running' ? 'pause' : 'resume')
      .catch(() => setError(SEND_FAILED));
  };

  // The strip's presses go one after the other (useCountdownCommands); one that fails says so where the page does, and
  // those waiting behind it are dropped. The line is cleared when a button is pressed, not when its call goes out: a
  // press that waited its turn must not take away what has failed since.
  const { setCountdown } = presentation;
  const pressCountdown = useCallback(
    (command: CountdownCommand, key: string) => {
      return setCountdown(command, key).catch((error: unknown) => {
        setError(SEND_FAILED);
        throw error;
      });
    },
    [setCountdown],
  );

  // The same for the wheel's strip (useWheelCommands).
  const { setWheel } = presentation;
  const pressWheel = useCallback(
    (command: WheelCommand, key: string, index?: number) => {
      return setWheel(command, key, index).catch((error: unknown) => {
        // Not SEND_FAILED: a spin the server took can still fail on the way back.
        setError(WHEEL_FAILED);
        throw error;
      });
    },
    [setWheel],
  );

  const openSheet = () => {
    focusAfter.current = 'sheet';
    setSheetOpen(true);
  };
  const closeSheet = (focus: 'slides' | 'next') => {
    focusAfter.current = focus;
    setSheetOpen(false);
  };

  return (
    <main
      ref={pageRef}
      data-testid="speaker-page"
      data-deck-id={id}
      data-status={status}
      className={`${PAGE_CLASS} ${SIDEWAYS_CLASS}`}
      onFocus={(event) => {
        lastFocused.current = event.target;
      }}
    >
      {showSheet && (
        <div
          ref={sheetRef}
          className="min-h-0 flex-1 overflow-auto sideways:col-span-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:col-span-2 sideways:row-span-3 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-span-3"
        >
          <SlidesSheet
            view={view}
            current={state.slide}
            skipDeepDives={skip}
            onJump={(n) => {
              send({ slide: n, step: 0 });
              closeSheet('next');
            }}
            onClose={() => {
              // A row calls onJump then onClose: keep the jump's focus target (Next).
              if (focusAfter.current !== 'next') closeSheet('slides');
            }}
          />
        </div>
      )}
      {/* Hidden, not removed, behind the slides sheet: a strip stays folded or open as the speaker left it. */}
      <div ref={remoteRef} hidden={showSheet} className="contents">
        <div className="min-w-0 sideways:col-start-1 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:col-start-1 sideways:row-start-1 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-start-1">
          <StatusBar
            status={status}
            timerState={state.timer.state}
            elapsedMs={elapsedMs}
            talkMinutes={state.talkMinutes}
            slide={state.slide}
            total={view.slides.length}
            part={part}
            readOnly={other !== null}
            onTimerTap={onTimerTap}
          />
        </div>
        <div className="min-w-0 sideways:col-start-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:col-start-2 sideways:row-start-1 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-start-1 sideways:pt-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:pt-2">
          {other !== null && <ControlBanner name={other.name} onTakeControl={takeControl} />}
        </div>
        {/* The middle scrolls when it is too tall, so the buttons stay on screen and the notes keep some room. */}
        <div
          data-testid="speaker-middle"
          className="flex min-h-0 flex-1 flex-col overflow-y-auto sideways:contents pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:contents"
        >
          <div className="mt-2 grid shrink-0 gap-3 pointer-coarse:[@media(max-height:600px)]:mt-1 pointer-coarse:[@media(max-height:600px)]:gap-1 sideways:col-start-1 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:col-start-1 sideways:row-span-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-span-2 sideways:row-start-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-start-2 sideways:min-h-0 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:min-h-0 sideways:content-start pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:content-start sideways:overflow-y-auto pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:overflow-y-auto">
            {/* Once the screen is no longer a phone's, the line over the slide offers the window instead. */}
            {!unfolded && (
              <PresenterWindowNote
                onClosed={() => (other ? focusTakeControl() : nextRef.current?.focus())}
              />
            )}
            {/* In the scrolling part, so a tall notice never pushes Next or the notes off the screen. */}
            {status !== 'live' && (
              <div
                ref={reconnectingRef}
                data-testid="speaker-reconnecting"
                role="status"
                tabIndex={-1}
                className="mx-4 flex shrink-0 gap-2.5 rounded-xl border border-red-300/40 bg-red-950/60 px-3 py-2.5 text-sm"
              >
                <span
                  aria-hidden
                  data-testid="speaker-reconnecting-spinner"
                  className="mt-0.5 size-4 shrink-0 animate-spin rounded-full border-2 border-red-200/30 border-t-red-100 motion-reduce:animate-none"
                />
                <p className="m-0">
                  <b>This phone lost its connection.</b> The laptop was last on slide {state.slide}.
                  If it is still connected, its keys work. Taps here do nothing until this
                  reconnects.
                </p>
              </div>
            )}
            {/* A foldable's cover screen is wide and short: a narrower slide leaves room for the notes. */}
            {/* With a countdown between two other strips, or a wheel among three or more, there is a second row of them,
                and the hand-out strip over any strip is another: a short upright screen gives it the room from the
                slide, as much as its height asks, so two lines of notes stay in view. */}
            <div className="relative mx-auto w-full pointer-coarse:[@media(orientation:portrait)_and_(min-width:440px)_and_(max-width:599px)_and_(max-height:700px)]:max-w-[calc(75dvh-90px)] [@media(orientation:portrait)_and_(max-height:712px)]:[main:has(fieldset>:is(section~.countdown-strip~section,.wheel-strip~section~section,section~.wheel-strip~section,section~section~.wheel-strip))_&]:max-w-[max(14rem,calc(178dvh-870px))] [@media(orientation:portrait)_and_(max-height:712px)]:[main[data-testid]:has(.hand-out-strip~fieldset>section)_&]:max-w-[max(9rem,calc(178dvh-870px))]">
              <FoldSwitchBar
                to="window"
                changed={unfolded}
                connected={live}
                onLostFocus={() => (other ? focusTakeControl() : nextRef.current?.focus())}
              />
              <NowSlide
                view={view}
                slide={state.slide}
                step={state.step}
                black={state.black}
                countdown={state.countdown ?? null}
                wheel={state.wheel ?? null}
              />
            </div>
            <NextRow
              view={view}
              slide={state.slide}
              preview={preview}
              deepDives={deepDives}
              skipDeepDives={skip}
              wheel={state.wheel ?? null}
            />
          </div>
          {/* Beside the slide, the status line's row is empty on this side unless the banner is in it. */}
          <div
            className={`flex grow flex-col ${other === null ? NOTES_FROM_TOP : NOTES_UNDER_BANNER} sideways:col-start-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:col-start-2 sideways:min-h-0 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:min-h-0 sideways:overflow-y-auto pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:overflow-y-auto`}
          >
            {/* Outside the row, so it is readable while another phone holds control. */}
            <HandOutStrip
              deckId={id}
              files={view.files ?? []}
              slide={state.slide}
              sessionLive={audience.live}
              canPress={canDrive}
            />
            {/* While another phone holds control, nothing here may change the talk: a disabled fieldset disables
                  every button inside it, the Q&A sheet's too. */}
            <StripRow disabled={other !== null}>
              {quick.control || quick.open ? (
                <QuickPollStrip deckId={id} onSaveForm={setSaveForm} />
              ) : (
                <QuizShowProvider
                  slides={view.slides}
                  slide={state.slide}
                  step={state.step}
                  toStep={(step) => send({ step })}
                >
                  <PollStrip deckId={id} />
                </QuizShowProvider>
              )}
              <SpeakerOpenStrip deckId={id} />
              <CountdownStrip
                countdown={state.countdown}
                slides={view.slides}
                slide={state.slide}
                connected={canDrive}
                onPress={() => setError('')}
                setCountdown={pressCountdown}
              />
              <WheelStrip
                wheel={state.wheel ?? null}
                entries={wheelEntries(view, state.slide)}
                connected={canDrive}
                readOnly={other !== null}
                onPress={() => setError('')}
                setWheel={pressWheel}
              />
              <QaStrip deckId={id} />
            </StripRow>
            <div className="relative mt-3 min-h-32 shrink-0 grow pointer-coarse:[@media(max-height:600px)]:mt-1">
              <div className="absolute inset-0 flex flex-col">
                <SpeakerNotes view={view} slide={state.slide} step={state.step} lastKnown={!live} />
              </div>
            </div>
          </div>
        </div>
        <div className="min-w-0 sideways:col-start-2 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:col-start-2 sideways:row-start-3 pointer-coarse:[@media(orientation:landscape)_and_(min-width:600px)]:row-start-3">
          {(error || quickError || refreshFailed) && (
            <p data-testid="speaker-error" role="alert" className="mx-4 mt-2 text-sm text-red-300">
              {error || quickError || REFRESH_FAILED}
            </p>
          )}
          <NavButtons
            previous={previousLabel}
            next={nextButtonLabel}
            disabled={!canDrive}
            onPrevious={() => send(previous)}
            onNext={() => send(next)}
            nextRef={nextRef}
            previousRef={previousRef}
          />
          <ActionRow
            skipDeepDives={skip}
            black={state.black}
            disabled={!canDrive}
            onSlides={openSheet}
            onSkip={() => send({ skipDeepDives: !skip })}
            onBlack={() => send({ black: !state.black })}
            joinBar={audience.live ? { on: joinBarOn, onToggle: toggleJoinBar } : undefined}
            ask={{
              off: quick.off,
              onOpen: () => {
                setError('');
                ask.open();
              },
              buttonRef: askRef,
            }}
            slidesRef={slidesRef}
          />
        </div>
      </div>
      {asking && <AskSheet deckId={id} onClose={ask.close} onStarted={ask.started} />}
      {/* A tap on it moves no focus. */}
      {ask.covered && (
        <div aria-hidden className="fixed inset-0 z-50" onMouseDown={(e) => e.preventDefault()} />
      )}
    </main>
  );
}

// The entries of the slide on screen, in list order. A template's own `wheel` layout may have none of ours.
function wheelEntries(view: PresenterView, slide: number): readonly string[] {
  const shown = view.slides[slide - 1];
  return shown?.layout === 'wheel' && Array.isArray(shown.slots.entries) ? shown.slots.entries : [];
}
