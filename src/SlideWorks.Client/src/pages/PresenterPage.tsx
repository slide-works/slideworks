import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { countdownKey } from '../countdown/countdownKey';
import { useCountdownPhase } from '../countdown/phase';
import { CountdownPanel } from '../countdown/presenter/CountdownPanel';
import { COUNTDOWN_PANEL_TEST_IDS } from '../countdown/presenter/testIds';
import { useCountdownCommands } from '../countdown/presenter/useCountdownCommands';
import { presenterView } from '../countdown/presenterView';
import { getPresenterView } from '../api/presenter';
import { usePhone } from '../platform/usePhone';
import { useWakeLock } from '../remote/speaker/useWakeLock';
import type { PresenterView } from '../api/types';
import {
  deepDivesAhead,
  nextPosition,
  nextPreview,
  previousPosition,
  type Position,
} from '../presentation/navigate';
import { deviceLabel } from '../presentation/deviceLabel';
import { KeysDialog, TypedSlide, type KeyRow } from '../presentation/KeysHelp';
import { Overview } from '../presentation/Overview';
import { PhoneConnectDialog } from '../presentation/PhoneConnectDialog';
import { NextPanel } from '../presentation/presenter/NextPanel';
import { FoldSwitchBar, useFoldChange } from '../presentation/FoldSwitchBar';
import { notesSlide } from '../presentation/notesPlace';
import { NotesPanel } from '../presentation/presenter/NotesPanel';
import { NowPanel } from '../presentation/presenter/NowPanel';
import { AskMenuPlace, AskRoom } from '../presentation/presenter/AskRoom';
import { PresenterGrid } from '../presentation/presenter/PresenterGrid';
import {
  presenterPageClass,
  typedSlideClass,
  usePresenterTablet,
} from '../presentation/presenter/presenterLayout';
import { PresenterTopBarLive } from '../presentation/presenter/PresenterTopBarLive';
import {
  usePresenterKeys,
  type PresenterKeyActions,
} from '../presentation/presenter/usePresenterKeys';
import { QuickPollPanel } from '../quickPolls/presenter/QuickPollPanel';
import { useAsk } from '../quickPolls/useAsk';
import { useQuickPoll } from '../quickPolls/useQuickPoll';
import type { LayoutName } from '../slides/slots';
import type { PresentationState, PresentationUpdate, TimerCommand } from '../presentation/types';
import { usePresentation, type Presentation } from '../presentation/usePresentation';
import { OpenResponseControlLive } from '../openResponses/presenter/OpenResponseControlLive';
import { PresenterOpenPanel } from '../openResponses/presenter/PresenterOpenPanel';
import { PollControlLive } from '../polls/presenter/PollControlLive';
import { PollPanel } from '../polls/presenter/PollPanel';
import { QuizShowProvider } from '../quiz/presenter/QuizShow';
import { QaControlLive } from '../qa/presenter/QaControlLive';
import { QaPanel } from '../qa/presenter/QaPanel';
import { QuestionsToolBar } from '../qa/presenter/QuestionsToolBar';
import { useDeckRealtime } from '../realtime/useDeckRealtime';
import { useReReadOnJoin } from '../realtime/useReReadOnJoin';
import { anyAhead, filesAhead } from '../deckFiles/handout/filesAhead';
import { HandOutCard } from '../deckFiles/handout/HandOutCard';
import type { HandOutSlotProps } from '../deckFiles/handout/useHandOut';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import { JoinProvider } from '../slides/JoinContext';
import { WheelPanel } from '../wheel/presenter/WheelPanel';
import { useWheelCommands } from '../wheel/presenter/useWheelCommands';
import { stepWords, wheelView } from '../wheel/presenterView';
import { useSpin } from '../wheel/useSpin';

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: PresenterView }
  | { kind: 'notFound' }
  | { kind: 'failed'; message: string };

// The notes' font size in pixels, kept per browser.
const NOTES_SIZE_KEY = 'slideworks.presenter.notesSize';
const NOTES_SIZE = { min: 12, max: 36, step: 2, initial: 18 };

// The keys that work in this window, for the ? panel.
const PRESENTER_KEYS: KeyRow[] = [
  ['→ · Page Down · Space', 'Next'],
  ['← · Page Up', 'Previous'],
  ['Home · End', 'First or last slide'],
  ['Number, then Enter', 'Go to that slide'],
  ['O', 'Overview'],
  ['N', 'Notes'],
  ['D', 'Skip deep dives'],
  ['B · .', 'Black screen'],
  ['T', 'Reset the timer'],
  ['Q', 'Questions'],
  ['P', 'Ask the room, or open or close the poll, word cloud or answers'],
  ['R', 'Reveal the poll results'],
  ['A', "Show the poll's answer"],
  ['H', 'Hide the focused word or answer'],
  ['Esc', 'Close the overview or a dialog'],
  ['?', 'This list'],
];
// Listed only for a deck with a timer.
const COUNTDOWN_KEY_ROW: KeyRow = ['C', 'Start or pause the countdown'];
// Listed only for a deck with a wheel.
const WHEEL_KEY_ROW: KeyRow = ['W', 'Spin the wheel'];

const MOVE_FAILED = "Couldn't move the presentation. Check your connection and try again.";
const TIMER_FAILED = "Couldn't change the timer. Check your connection and try again.";

// /decks/:id/present (C6). A phone is sent on to its remote before anything joins the talk, so it never appears there
// as a presenter window; ?window=1 opens the window anyway. Judged once, as the page opens: turning moves no one.
export function PresenterPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const phone = usePhone();
  const [sendOn] = useState(() => phone && params.get('window') !== '1');
  // A replace, so Back goes to where the person came from.
  if (sendOn) return <Navigate to={`/remote/${id}`} replace state={{ presenterWindow: true }} />;
  return <PresenterWindow />;
}

// The presenter window (P8): signed in, with no Shell chrome. It joins the deck's presentation as
// the presenter and shows the slide the audience sees now, what comes next, the notes, the timer and the tools. It never
// keeps a position of its own: every key and button sends the new position with update, and the window renders the
// state the server sends back (D4).
function PresenterWindow() {
  const { id = '' } = useParams();
  const folded = useFoldChange('remote');
  // Computed once: a new label would rejoin the presentation.
  const [label] = useState(() => deviceLabel(navigator.userAgent, 'Browser'));
  const { load, refreshFailed } = usePresenterView(id);
  const presentation = usePresentation(id, 'presenter', label);
  const { status, state, clockMinutes } = presentation;
  const view = load.kind === 'loaded' ? load.view : null;

  const [error, setError] = useState('');
  const [notesShown, setNotesShown] = useState(true);
  const [notesSize, setNotesSize] = useState(readNotesSize);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [keysShown, setKeysShown] = useState(false);
  // Ask the room was asked for; AskRoom says whether it is open.
  const [askAsked, setAskAsked] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const overviewButton = useRef<HTMLButtonElement>(null);
  const phoneButton = useRef<HTMLButtonElement>(null);
  const questionsButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  const tablet = usePresenterTablet();
  // A tablet that sleeps in the middle of a talk loses the notes and the way to move on.
  useWakeLock(tablet !== null && status === 'live');

  // Whether an audience window has ever been here, to say "closed" only of one that was.
  const hasAudience =
    state?.connected.some((connection) => connection.role === 'audience') ?? false;
  const [hadAudience, setHadAudience] = useState(false);
  if (hasAudience && !hadAudience) setHadAudience(true);

  const ready = view !== null && state !== null && clockMinutes !== null;
  const controls = usePresenterControls(view, state, presentation, setError);
  const countdownTime = useCountdownPhase(state?.countdown);
  const countdownCommands = useCountdownCommands(presentation.setCountdown, status === 'live');
  const countdownInput = {
    countdown: state?.countdown,
    phase: countdownTime?.phase,
    leftMs: countdownTime?.leftMs,
    slides: view?.slides ?? [],
    slide: state?.slide ?? 0,
  };
  // Null: no panel.
  const countdown = presenterView(countdownInput);
  const countdownRunning = countdownTime?.phase === 'running' || countdownTime?.phase === 'last';
  const hasTimer = view?.slides.some((slide) => slide.timer) ?? false;
  // What C and the tool do. Nothing at zero.
  const countdownRequest = countdownKey(countdownInput);
  const toggleCountdown = countdownRequest
    ? () => countdownCommands.send(countdownRequest)
    : undefined;
  const wheelCommands = useWheelCommands(presentation.setWheel, status === 'live');
  const wheelSpin = useSpin(state?.wheel);
  // Null: the slide on screen is not a wheel.
  const wheel = state?.wheel
    ? wheelView({
        wheel: state.wheel,
        entries: entriesOf(view, state.slide),
        spinning: wheelSpin.spinning,
        connected: status === 'live',
      })
    : null;
  const hasWheel = view?.slides.some((slide) => slide.layout === 'wheel') ?? false;
  // W is the Spin button: nothing while that is off.
  const spinButton = wheel?.buttons.find((button) => button.command === 'spin' && button.enabled);
  const spinWheel = spinButton ? () => wheelCommands.send(spinButton) : undefined;
  const closeOverview = useCallback(() => setOverviewOpen(false), []);
  const closePhone = useCallback(() => setPhoneOpen(false), []);
  const reopenAudience = useCallback(() => {
    if (view) window.open(view.audienceUrl, `sw-audience-${view.id}`);
  }, [view]);
  const changeNotesSize = (by: number) => {
    const next = Math.min(NOTES_SIZE.max, Math.max(NOTES_SIZE.min, notesSize + by));
    setNotesSize(next);
    saveNotesSize(next);
  };

  const typed = usePresenterKeys(
    // With the Ask the room menu open, its keys are the only ones.
    askAsked
      ? null
      : controls && {
          ...controls.keys,
          toggleNotes: () => setNotesShown((shown) => !shown),
          toggleOverview: () => setOverviewOpen((open) => !open),
          questions: () => setQuestionsOpen((open) => !open),
          countdown: toggleCountdown,
          spinWheel,
          help: () => setKeysShown(true),
          close: () => {
            setOverviewOpen(false);
            setPhoneOpen(false);
          },
        },
    overviewOpen || phoneOpen,
    state?.slide,
  );
  useFocusOnReady(ready, mainRef);
  useFocusOnClose(overviewOpen, overviewButton);
  // On a tablet the phone dialog is opened from the More panel.
  useFocusOnClose(phoneOpen, tablet ? moreButton : phoneButton);
  useFocusOnPanelClose(questionsOpen, questionsButton);
  // The countdown's panel goes with its last button, after Clear: focus that was on it goes back to the window.
  useFocusOnPanelClose(countdown !== null, mainRef);
  // The wheel's goes when the talk leaves its slide.
  useFocusOnPanelClose(wheel !== null, mainRef);

  if (load.kind === 'notFound' || status === 'refused') {
    return (
      <main
        data-testid="presenter-page"
        data-deck-id={id}
        className="grid min-h-dvh content-center justify-items-center gap-2 bg-[#0a0e16] px-4 text-center text-[#e2e8f0]"
      >
        <h1 data-testid="presenter-not-found" className="page-title text-[#e2e8f0]">
          Deck not found
        </h1>
        <p className="text-meta text-[#94a3b8]">
          It may have been deleted, or it isn't yours to present.
        </p>
        <Link to="/decks" className="text-meta text-[#8ea5ff]">
          Back to your decks
        </Link>
      </main>
    );
  }

  if (!ready || !controls) {
    return (
      <main
        data-testid="presenter-page"
        data-deck-id={id}
        className="grid min-h-dvh content-center justify-items-center bg-[#0a0e16] px-4 text-[#e2e8f0]"
      >
        {load.kind === 'failed' ? (
          <p role="alert" data-testid="presenter-load-error" className="text-meta text-[#fca5a5]">
            {load.message}
          </p>
        ) : (
          <p data-testid="presenter-connecting" role="status" className="text-meta text-[#94a3b8]">
            Joining the presentation…
          </p>
        )}
      </main>
    );
  }

  // A tablet opens no audience window of its own, so it only hears of one that was here and closed.
  const noAudience = status === 'live' && !hasAudience && (!tablet || hadAudience);
  const phonesConnected = state.connected.filter((c) => c.role === 'phone').length;
  const message = error || (refreshFailed ? "Couldn't load the deck's latest changes." : '');

  // The presenter view is the owner's, so the window is the owner's: its slides know the deck's join, and its top bar
  // carries the live chip (SW-5 D19).
  return (
    <JoinProvider deckId={view.id} join={view.join} owner>
      <main
        ref={mainRef}
        data-testid="presenter-page"
        data-deck-id={id}
        tabIndex={-1}
        aria-label={`Presenting ${view.title}`}
        className={presenterPageClass(tablet)}
      >
        <PresenterControls
          deckId={id}
          slide={state.slide}
          layout={view.slides[state.slide - 1]?.layout}
        >
          <AskRoom
            deckId={id}
            slide={state.slide}
            asked={askAsked}
            onAsk={setAskAsked}
            covered={overviewOpen || phoneOpen}
            opener={tablet ? moreButton : askButton}
            buttonRef={askButton}
            page={mainRef}
          >
            <PresenterTopBarLive
              view={view}
              state={state}
              elapsedMs={presentation.elapsedMs}
              clockMinutes={clockMinutes}
              onTimer={controls.timer}
              deckTitle={view.title}
              joinBar={view.look.joinBar}
              captions={view.look.captions}
              lookRead={view.look}
              tablet={
                tablet
                  ? {
                      notesShown,
                      onNotes: () => setNotesShown((shown) => !shown),
                      phonesConnected,
                      onPhone: () => setPhoneOpen(true),
                      audience: hasAudience ? 'open' : hadAudience ? 'closed' : 'never',
                      onAudience: reopenAudience,
                      moreRef: moreButton,
                    }
                  : undefined
              }
            />

            {status === 'reconnecting' && (
              <p
                data-testid="presenter-reconnecting"
                role="status"
                className="bg-[#b4580b]/25 px-4 py-2 text-sm text-[#fdba74]"
              >
                Reconnecting · the audience window won't follow until it's back
              </p>
            )}
            {noAudience && (
              <p
                data-testid="presenter-audience-closed"
                role="status"
                className="flex items-center gap-2 bg-white/5 px-4 py-2 text-sm"
              >
                {hadAudience ? 'Audience window closed' : 'No audience window'} ·
                <button
                  type="button"
                  data-testid="presenter-audience-reopen"
                  aria-label={
                    hadAudience ? 'Reopen the audience window' : 'Open the audience window'
                  }
                  className="tap relative z-1 font-semibold text-[#8ea5ff] underline pointer-coarse:-my-3 focus-visible:outline-2 focus-visible:outline-[#8ea5ff]"
                  onClick={reopenAudience}
                >
                  {hadAudience ? 'Reopen' : 'Open'}
                </button>
              </p>
            )}
            <PresenterError deckId={id} message={message} />

            {/* No height: it lies over the top of what is under the messages. */}
            <div className="relative">
              <FoldSwitchBar
                to="remote"
                changed={folded}
                connected={status === 'live'}
                onLostFocus={() => mainRef.current?.focus()}
              />
            </div>

            <PresenterGrid
              tablet={tablet}
              deckId={id}
              questionsOpen={questionsOpen}
              countdown={
                countdown && { running: countdownRunning, testId: COUNTDOWN_PANEL_TEST_IDS.panel }
              }
              wheel={wheel !== null}
              handOutShown={anyAhead(filesAhead(view.files ?? [], state.slide))}
              handOut={
                <PresenterHandOut
                  deckId={id}
                  files={view.files ?? []}
                  slide={state.slide}
                  canPress={status === 'live'}
                />
              }
              notes={
                notesShown && (
                  <NotesPanel
                    tablet={tablet !== null}
                    notes={view.slides[state.slide - 1]?.notes ?? null}
                    size={notesSize}
                    place={notesSlide(view, state.slide)}
                    onSmaller={() => changeNotesSize(-NOTES_SIZE.step)}
                    onLarger={() => changeNotesSize(NOTES_SIZE.step)}
                  />
                )
              }
              now={
                <NowPanel
                  tablet={tablet !== null}
                  audience={hasAudience}
                  view={view}
                  slide={state.slide}
                  step={state.step}
                  black={state.black}
                  countdown={state.countdown ?? null}
                  wheel={state.wheel ?? null}
                  nextName={controls.nextName}
                  previousName={controls.previousName}
                  onNext={controls.keys.next}
                  onPrevious={controls.keys.previous}
                />
              }
              next={
                <NextPanel
                  tablet={tablet !== null}
                  view={view}
                  preview={controls.preview}
                  deepDivesAhead={controls.deepDivesAhead}
                  skipDeepDives={state.skipDeepDives}
                  wheel={state.wheel ?? null}
                />
              }
              panels={
                <>
                  <QuizShowProvider
                    slides={view.slides}
                    slide={state.slide}
                    step={state.step}
                    toStep={controls.toStep}
                  >
                    <PresenterPollPlace deckId={id} overlayOpen={overviewOpen || phoneOpen} />
                  </QuizShowProvider>
                  <PresenterOpenPanel deckId={id} overlayOpen={overviewOpen || phoneOpen} />
                  {wheel && (
                    <WheelPanel
                      view={wheel}
                      busy={wheelCommands.busy}
                      error={wheelCommands.errorFor(wheel)}
                      onCommand={wheelCommands.send}
                    />
                  )}
                  {countdown && (
                    <CountdownPanel
                      view={countdown}
                      phase={countdownTime?.phase}
                      connected={status === 'live'}
                      busy={countdownCommands.busy}
                      error={countdownCommands.errorFor(countdown)}
                      keyC={countdownRequest !== null}
                      onCommand={countdownCommands.send}
                    />
                  )}
                  {questionsOpen && <QaPanel deckId={id} />}
                </>
              }
            >
              {overviewOpen && (
                <div className="absolute inset-0 z-10 overflow-auto bg-[#0a0e16]">
                  <Overview
                    tablet={tablet !== null}
                    view={view}
                    current={state.slide}
                    skipDeepDives={state.skipDeepDives}
                    onJump={(n) => {
                      controls.keys.jump(n);
                      closeOverview();
                    }}
                    onClose={closeOverview}
                  />
                </div>
              )}
            </PresenterGrid>

            <AskMenuPlace deckId={id} tablet={tablet !== null} onClose={() => setAskAsked(false)} />

            <QuestionsToolBar
              deckId={id}
              overviewOpen={overviewOpen}
              notesShown={notesShown}
              skipDeepDives={state.skipDeepDives}
              black={state.black}
              phonesConnected={phonesConnected}
              onOverview={() => setOverviewOpen((open) => !open)}
              onNotes={() => setNotesShown((shown) => !shown)}
              onSkip={controls.keys.toggleSkip}
              onBlack={controls.keys.toggleBlack}
              onPhone={() => setPhoneOpen(true)}
              questionsOpen={questionsOpen}
              onQuestions={() => setQuestionsOpen((open) => !open)}
              overviewRef={overviewButton}
              phoneRef={phoneButton}
              questionsRef={questionsButton}
              countdown={
                hasTimer
                  ? {
                      pressed: countdownRunning,
                      available: countdown !== null,
                      onToggle: () => toggleCountdown?.(),
                    }
                  : undefined
              }
              tablet={
                tablet
                  ? {
                      nextName: controls.nextName,
                      previousName: controls.previousName,
                      onNext: controls.keys.next,
                      onPrevious: controls.keys.previous,
                    }
                  : undefined
              }
            />
          </AskRoom>
        </PresenterControls>
        <PhoneConnectDialog
          remoteUrl={view.remoteUrl}
          open={phoneOpen}
          onClose={closePhone}
          phones={state.connected.filter((c) => c.role === 'phone')}
        />
        <TypedSlide digits={typed} className={typedSlideClass(tablet)} />
        {keysShown && (
          <KeysDialog rows={keyRows(hasTimer, hasWheel)} onClose={() => setKeysShown(false)} />
        )}
      </main>
    </JoinProvider>
  );
}

// C's row and W's go after Q's.
function keyRows(timer: boolean, wheel: boolean): KeyRow[] {
  const at = PRESENTER_KEYS.findIndex(([keys]) => keys === 'Q') + 1;
  return [
    ...PRESENTER_KEYS.slice(0, at),
    ...(timer ? [COUNTDOWN_KEY_ROW] : []),
    ...(wheel ? [WHEEL_KEY_ROW] : []),
    ...PRESENTER_KEYS.slice(at),
  ];
}

// The entries of the slide on screen, in list order. A template's own `wheel` layout may have none of ours.
function entriesOf(view: PresenterView | null, slide: number): readonly string[] {
  const shown = view?.slides[slide - 1];
  return shown?.layout === 'wheel' && Array.isArray(shown.slots.entries) ? shown.slots.entries : [];
}

// The hand-out card with the audience session's state, which is known only under JoinProvider.
function PresenterHandOut(props: Omit<HandOutSlotProps, 'sessionLive'>) {
  const { live } = useLiveSessionContext();
  return <HandOutCard {...props} sessionLive={live} />;
}

// The live poll, open-response and Q&A controls for the presenter's slide, over the Now preview and the panels.
function PresenterControls({
  deckId,
  slide,
  layout,
  children,
}: {
  deckId: string;
  slide: number;
  layout: LayoutName | undefined;
  children: ReactNode;
}) {
  return (
    <QaControlLive deckId={deckId} slide={slide}>
      <PollControlLive deckId={deckId} slide={slide} layout={layout}>
        <OpenResponseControlLive deckId={deckId} slide={slide}>
          {children}
        </OpenResponseControlLive>
      </PollControlLive>
    </QaControlLive>
  );
}

// A quick poll's panel takes the poll panel's place while it is on the presenter's slide (SW-619 C7).
function PresenterPollPlace({ deckId, overlayOpen }: { deckId: string; overlayOpen: boolean }) {
  const quick = useQuickPoll(deckId);
  return quick.control || quick.open ? (
    <QuickPollPanel deckId={deckId} overlayOpen={overlayOpen} />
  ) : (
    <PollPanel deckId={deckId} overlayOpen={overlayOpen} />
  );
}

// The page's message line. A quick poll's failure shows here too, unless the open Ask the room menu or the quick
// poll's panel draws it.
function PresenterError({ deckId, message }: { deckId: string; message: string }) {
  const { control, open, error } = useQuickPoll(deckId);
  const ask = useAsk();
  const shown = message || (ask?.open || control || open ? null : error);
  if (!shown) return null;
  return (
    <p
      data-testid="presenter-error"
      role="alert"
      className="bg-[#c0362c]/25 px-4 py-2 text-sm text-[#fca5a5]"
    >
      {shown}
    </p>
  );
}

// GET /api/decks/{id}/presenter (P3), read again on every change to the deck so an agent's edit mid-talk shows in
// place, and after every join of the deck's events. A failed re-read keeps the deck already shown and says so.
function usePresenterView(id: string): { load: Load; refreshFailed: boolean } {
  const [result, setResult] = useState<{ id: string; load: Load; refreshFailed: boolean } | null>(
    null,
  );
  const latest = useRef(0);

  const read = useCallback(() => {
    const seq = ++latest.current;
    const show = (load: Load) => {
      if (seq !== latest.current) return;
      setResult((current) =>
        load.kind === 'failed' && current?.id === id && current.load.kind === 'loaded'
          ? { ...current, refreshFailed: true }
          : { id, load, refreshFailed: false },
      );
    };
    return getPresenterView(id).then(
      (view) => show({ kind: 'loaded', view }),
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 404) show({ kind: 'notFound' });
        else
          show({
            kind: 'failed',
            message: error instanceof ApiError ? error.message : "Can't reach SlideWorks.",
          });
      },
    );
  }, [id]);

  // Events only arrive from the join on, so each join reads again, the first one too.
  const onJoined = useReReadOnJoin(read, latest);
  useDeckRealtime(id, () => void read(), onJoined);

  return result?.id === id
    ? { load: result.load, refreshFailed: result.refreshFailed }
    : { load: { kind: 'loading' }, refreshFailed: false };
}

type Controls = {
  keys: Omit<PresenterKeyActions, 'toggleNotes' | 'toggleOverview' | 'close' | 'help'>;
  timer(cmd: TimerCommand): void;
  // To a step of the slide on screen, for the quiz panel (SW-11).
  toStep(step: number): void;
  preview: ReturnType<typeof nextPreview>;
  deepDivesAhead: number;
  nextName: string;
  previousName: string;
};

// Every move, worked out with the navigation rules (P5) from the state the server sent and sent back with update.
// A failed call shows a message; the next one that works clears it. null until there is a deck and a state.
function usePresenterControls(
  view: PresenterView | null,
  state: PresentationState | null,
  presentation: Presentation,
  setError: (message: string) => void,
): Controls | null {
  const { update, timer } = presentation;
  const slides = view?.slides;
  const stepCounts = useMemo(() => slides?.map((slide) => slide.steps) ?? [], [slides]);
  const deepDives = useMemo(
    () => new Set(slides?.filter((slide) => slide.deepDive).map((slide) => slide.number)),
    [slides],
  );
  if (!view || !state) return null;

  const pos: Position = { slide: state.slide, step: state.step };
  const skip = state.skipDeepDives;
  const total = view.slides.length;
  const send = (u: PresentationUpdate) =>
    void update(u).then(
      () => setError(''),
      () => setError(MOVE_FAILED),
    );
  const move = (to: Position) => {
    if (to.slide === pos.slide && to.step === pos.step) return;
    send({ ...to, black: state.black, skipDeepDives: skip });
  };
  const runTimer = (cmd: TimerCommand) =>
    void timer(cmd).then(
      () => setError(''),
      () => setError(TIMER_FAILED),
    );
  const preview = nextPreview(pos, stepCounts, deepDives, skip);
  const previous = previousPosition(pos, stepCounts, deepDives, skip);

  return {
    keys: {
      next: () => move(nextPosition(pos, stepCounts, deepDives, skip)),
      previous: () => move(previous),
      first: () => move({ slide: 1, step: 0 }),
      last: () => move({ slide: total, step: 0 }),
      jump: (n) => {
        if (Number.isInteger(n) && n >= 1 && n <= total) move({ slide: n, step: 0 });
      },
      toggleBlack: () => send({ ...pos, black: !state.black, skipDeepDives: skip }),
      toggleSkip: () => send({ ...pos, black: state.black, skipDeepDives: !skip }),
      resetTimer: () => runTimer('reset'),
    },
    toStep: (step) => move({ slide: pos.slide, step }),
    timer: (cmd) => runTimer(cmd),
    preview,
    deepDivesAhead: deepDivesAhead(pos, deepDives),
    nextName: nextNameOf(view, preview, state.wheel),
    previousName:
      previous === pos ? 'Previous: this is the start' : `Previous: ${placeOf(view, previous)}`,
  };
}

function nextNameOf(
  view: PresenterView,
  preview: ReturnType<typeof nextPreview>,
  wheel: PresentationState['wheel'],
): string {
  switch (preview.kind) {
    case 'step':
      return `Next: ${stepWords(view.slides[preview.slide - 1], preview.step, wheel)}`;
    case 'slide':
      return `Next: ${placeOf(view, { slide: preview.slide, step: 0 })}`;
    case 'end':
      return 'Next: this is the end of the deck';
  }
}

// "slide 9: The difference is when the customer gets to answer", or "slide 3, reveal 4". A wheel's step is not a
// reveal, so its slide is named alone.
function placeOf(view: PresenterView, pos: Position): string {
  const headline = view.slides[pos.slide - 1]?.headline;
  const slide = headline ? `slide ${pos.slide}: ${headline}` : `slide ${pos.slide}`;
  const reveals = pos.step > 0 && !view.slides[pos.slide - 1]?.wheel;
  return reveals ? `${slide}, reveal ${pos.step}` : slide;
}

// Focuses the window once it can be driven, so its keys work without a click.
function useFocusOnReady(ready: boolean, target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (ready) target.current?.focus({ preventScroll: true });
  }, [ready, target]);
}

// Puts focus on the Questions tool when the panel closes, only if focus was lost with it (it was inside the panel and
// is now on the body). Focus on the page stays there, so Space still moves the talk instead of pressing the tool.
function useFocusOnPanelClose(open: boolean, tool: RefObject<HTMLElement | null>) {
  const wasOpen = useRef(open);
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (wasOpen.current && !open && lost) tool.current?.focus();
    wasOpen.current = open;
  }, [open, tool]);
}

// Puts focus back on the button that opened something, once it closes.
function useFocusOnClose(open: boolean, opener: RefObject<HTMLElement | null>) {
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus();
    wasOpen.current = open;
  }, [open, opener]);
}

function readNotesSize(): number {
  try {
    const size = Number(localStorage.getItem(NOTES_SIZE_KEY));
    return size >= NOTES_SIZE.min && size <= NOTES_SIZE.max ? size : NOTES_SIZE.initial;
  } catch {
    return NOTES_SIZE.initial;
  }
}

function saveNotesSize(size: number) {
  try {
    localStorage.setItem(NOTES_SIZE_KEY, String(size));
  } catch {
    // Storage is blocked (a private window): the size just isn't kept.
  }
}
