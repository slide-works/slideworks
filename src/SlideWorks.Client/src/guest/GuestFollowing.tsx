import { CountdownSourceProvider } from '../countdown/CountdownSource';
import { CountdownAnnouncement } from '../countdown/guest/CountdownAnnouncement';
import { CountdownChip } from '../countdown/guest/CountdownChip';
import { CountdownStrip } from '../countdown/guest/CountdownStrip';
import { SlideFilesCard } from '../deckFiles/guest/SlideFilesCard';
import { useSeatedFiles } from '../deckFiles/guest/useSeatedFiles';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { languageName } from '@slideworks/core/i18n';
import type { JoinView } from '../api/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, useCanvasScale } from '../player/useCanvasScale';
import { OpenAnswerCard } from '../openResponses/guest/OpenAnswerCard';
import { WordCard } from '../openResponses/guest/WordCard';
import { JoinProvider } from '../slides/JoinContext';
import { QA_SCREEN_OFF, QA_SCREEN_PENDING, QaScreenProvider } from '../qa/screen/QaScreenContext';
import { GuestQa } from '../qa/guest/GuestQa';
import { useAppLanguage } from '../i18n/AppLanguage';
import { ScreenLanguage } from '../i18n/ScreenLanguage';
import { useT } from '../i18n/useT';
import { UnliveQuizContext } from '../quiz/slides/UnliveQuizContext';
import { PollScreenProvider, type PollScreenSource } from '../slides/PollContext';
import { SlideRenderer } from '../slides/SlideRenderer';
import { WheelAnnouncement } from '../wheel/guest/WheelAnnouncement';
import { WheelSourceProvider } from '../wheel/WheelSource';
import { useQuestions } from '../qa/guest/useQuestions';
import type { PollBarsSeen } from '../polls/guest/PollAnswerLive';
import type { SlideDeck } from '../slides/slots';
import { ActivitySlot } from './ActivitySlot';
import type { AudienceCurrent, AudienceState } from './audienceEvents';
import type { GuestView } from './guestView';
import type { CaptionSource } from '../captions/captionFeed';
import { GuestFollowingHeader } from './GuestFollowingHeader';
import { GuestCaptions } from './captions/GuestCaptions';
import { LandscapeLayer } from './landscape/LandscapeLayer';
import { FallbackNote } from './language/FallbackNote';
import { LanguageBanner } from './language/LanguageBanner';
import { LanguageChip } from './language/LanguageChip';
import { LanguageSheet } from './language/LanguageSheet';
import type { GuestLanguageControl } from './language/useGuestLanguage';
import { useLandscape } from './language/useLandscape';
import { PortraitHint } from './landscape/PortraitHint';
import type { ScreenLock } from './listen/screenLock';
import type { SpeechEngine } from './listen/speechEngine';
import { ListenProvider } from './listen/ListenProvider';
import { ListeningRail } from './listen/ListeningRail';
import { useCaptionChoices } from './listen/useCaptionChoices';
import { PollChip, PollChipSaid } from './listen/PollChip';
import { ResumeBanner } from './listen/ResumeBanner';
import { GUEST_RIGHT_PANE_WIDTH } from '@slideworks/core/layout/foldLayout';
import styles from './GuestTwoPanes.module.css';
import { useGuestLayout } from './layout/useGuestLayout';
import { GUEST_TEST_IDS } from './testIds';
import type { AudienceStatus } from './useAudience';

// The deck's primary language on a live view. C6: a live guest view always carries translations, so a null is a broken
// contract and is thrown (the GuestErrorBoundary catches it), never turned into the reader's language (D23).
export function livePrimary(view: GuestView): string {
  if (view.translations === null)
    throw new Error('C6: a live guest view always carries translations');
  return view.translations.primary;
}

// The slide on screen, drawn at the 1920×1080 canvas size and scaled to the width it is given, in the deck's look. A
// black screen is a plain black box. It is a picture: inert and hidden from assistive tech, named by the caption around it.
function MirroredSlide({
  view,
  current,
  room,
  dimmed,
  small,
  smaller,
  lang,
  poll,
  quizOpened,
  countdown,
  wheel,
}: {
  view: GuestView;
  current: AudienceCurrent;
  room: AudienceState['room'];
  dimmed: boolean;
  // At most 6rem high and centred, to leave the screen to the card under it. Not where the slide fills the screen.
  small: boolean;
  // Smaller still on a short portrait screen, so that a quick poll's first answer is in view under its question.
  smaller: boolean;
  // The language the slide is in, so the browser and tokens.css pick that language's glyph forms; undefined while off.
  lang?: string;
  // The counts the card under the slide shows, so the slide's bars match it.
  poll: PollScreenSource;
  // The quiz's question on screen has opened, so the slots have its options.
  quizOpened: boolean;
  countdown: AudienceState['countdown'];
  wheel: AudienceState['wheel'];
}) {
  const { code = '' } = useParams();
  const frame = useRef<HTMLDivElement>(null);
  const canvasFit = useCanvasScale(frame);
  // Captions Below the slide (D23) take a fixed band, so in landscape the slide shrinks to leave it.
  const { captionPlace, captionsShown } = useCaptionChoices();
  const landscapeWidth =
    captionsShown && captionPlace === 'below'
      ? '[@media(orientation:landscape)_and_(max-height:500px)]:mb-16 [@media(orientation:landscape)_and_(max-height:500px)]:w-[min(100cqw,calc((100cqh_-_4rem)*16/9))]'
      : '[@media(orientation:landscape)_and_(max-height:500px)]:w-[min(100cqw,calc(100cqh*16/9))]';
  // The guest gets no parts or deep dives (D15): a slide shows no part tag, and the footer author is the presenter.
  const deck = useMemo<SlideDeck>(
    () => ({
      title: view.deckTitle,
      author: view.presenterName,
      parts: [],
      look: view.look,
      deepDives: [],
    }),
    [view.deckTitle, view.presenterName, view.look],
  );

  // Use the same configured join address as the presenter. Older servers only supply the code via the route.
  const join = useMemo<JoinView>(
    () => ({
      code,
      codeLabel: `${code.slice(0, 3)} ${code.slice(3)}`.trim(),
      joinUrl: view.joinUrl ?? `${window.location.origin}/j/${code}`,
      hostLabel: view.joinHostLabel ?? window.location.host,
      live: true,
    }),
    [code, view.joinUrl, view.joinHostLabel],
  );
  const countdownSource = useMemo(
    () => ({ countdown: countdown ?? null, settled: true }),
    [countdown],
  );
  // Without spin: a tap on a guest's wheel does nothing.
  const wheelSource = useMemo(() => ({ wheel: wheel ?? null }), [wheel]);
  const slide =
    current.layout === 'join'
      ? { ...current, slots: { ...current.slots, count: 'hidden' as const } }
      : current;

  return (
    <div
      ref={frame}
      data-testid={GUEST_TEST_IDS.slide}
      data-slide={current.index}
      data-step={current.step}
      data-black={current.black}
      aria-hidden
      inert
      className={`relative aspect-video w-full shrink-0 overflow-hidden rounded-[10px] bg-black shadow-[0_10px_30px_rgb(0_0_0/.35)] outline outline-white/10 ${landscapeWidth} [@media(orientation:landscape)_and_(max-height:500px)]:rounded-none ${dimmed ? 'opacity-60' : ''} ${small ? '[@media(orientation:portrait),(min-height:501px)]:mx-auto [@media(orientation:portrait),(min-height:501px)]:max-w-[calc(6rem*16/9)]' : ''} ${smaller ? '[@media(orientation:portrait)_and_(max-height:600px)]:max-w-[calc(4rem*16/9)]!' : ''}`}
    >
      {!current.black && (
        <div
          lang={lang}
          className="absolute top-0 left-0 overflow-hidden"
          style={{
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            transformOrigin: '0 0',
            transform: canvasFit ? `scale(${canvasFit.scale})` : undefined,
            visibility: canvasFit ? undefined : 'hidden',
          }}
        >
          <JoinProvider deckId="" join={join} owner={false}>
            {/* The phone draws no question list: "off" when the room has no round, else a blank Q&A body. */}
            <QaScreenProvider
              state={room !== null && room.round === null ? QA_SCREEN_OFF : QA_SCREEN_PENDING}
            >
              {/* The slide's own chrome reads in the deck's primary language, not the guest's (D23). */}
              <ScreenLanguage language={livePrimary(view)}>
                <UnliveQuizContext value={quizOpened}>
                  <PollScreenProvider source={poll}>
                    <CountdownSourceProvider source={countdownSource}>
                      <WheelSourceProvider source={wheelSource}>
                        <SlideRenderer
                          slide={{ ...slide, number: current.index, part: null, deepDive: false }}
                          deck={deck}
                          total={current.count}
                          step={current.step}
                        />
                      </WheelSourceProvider>
                    </CountdownSourceProvider>
                  </PollScreenProvider>
                </UnliveQuizContext>
              </ScreenLanguage>
            </QaScreenProvider>
          </JoinProvider>
        </div>
      )}
    </div>
  );
}

// Says whether a question of the guest's is waiting to send, for the reconnecting banner.
function QuestionWaiting({ onChange }: { onChange(waiting: boolean): void }) {
  const waiting = useQuestions().asking === 'queued';
  useEffect(() => {
    onChange(waiting);
    return () => onChange(false);
  }, [waiting, onChange]);
  return null;
}

// The slide mirror with a progress strip, and the activity card below it. It fills the screen shell: no background of its
// own, so the night surface shows through. While the connection comes back the slide is dimmed and the chip says Offline.
// In landscape the slide fills the screen and the rest is left out, which helps people far from the projector.
// A screen that is wide but not short (a foldable's inner screen or a tablet held sideways) gets one centred column whose
// slide is sized from the height, so the language chip, subtitles and Listen stay on screen under it.
export function GuestFollowing({
  view,
  state,
  status,
  language = null,
  captions,
  setListening,
  engine,
  screenLock,
  onQuestionWaiting,
  onPollPicked,
}: {
  view: GuestView;
  state: AudienceState;
  status: AudienceStatus;
  // The language choice, or null (the default) while the deck's translations are off.
  language?: GuestLanguageControl | null;
  // The subtitles source; the captions strip reads it.
  captions?: CaptionSource;
  // Tells the hub whether this phone is listening (C1); the listen controller calls it.
  setListening: (listening: boolean) => Promise<void>;
  // The listen controller's seams (speech and screen lock); the page passes none and gets the browser's.
  engine?: SpeechEngine;
  screenLock?: ScreenLock;
  // Told when a question of this guest's starts or stops waiting to send.
  onQuestionWaiting?(waiting: boolean): void;
  // Told whether this guest has anything picked on the poll.
  onPollPicked?(picked: boolean): void;
}) {
  const { code = '' } = useParams();
  const t = useT();
  const { ui } = useAppLanguage();
  const current = state.current;
  const filesHere = useSeatedFiles(state.files, status)?.filter((file) => file.here) ?? [];
  const reconnecting = status === 'reconnecting';
  const [sheetOpen, setSheetOpen] = useState(false);
  const landscape = useLandscape();
  // Two panes (C5): the same tree, placed by GuestTwoPanes.module.css. 'one' and 'full' are the layouts as built.
  const two = useGuestLayout().layout === 'two';
  const languages = language?.translations.languages ?? [];
  const picked = languages.find((entry) => entry.code === language?.current);
  const primary = languages.find((entry) => entry.code === language?.translations.primary);
  // One chip at a time: the header's in portrait, the landscape overlay's when the phone is sideways. Rendering both
  // would give the page two language chips.
  const chip =
    language && picked ? (
      <LanguageChip
        short={picked.short}
        label={t('Read the slides in {language}', { language: languageName(picked.code, ui) })}
        onOpen={() => setSheetOpen(true)}
      />
    ) : null;
  // A poll's card takes the screen on a phone: the slide only repeats its question (and in two panes stays). A quick
  // poll is asked over a slide it is often about, so that slide stays, as it does over a question.
  const activity = state.activity;
  const choiceCard = activity?.type === 'poll' && activity.ask === undefined;
  const quick = activity?.quick !== undefined;
  const choicePoll = choiceCard && !quick;
  // A question's card, and any quick poll's, scrolls with the page on one pane, and while it is open the slide above it
  // is small, as it is over an open card of a word cloud or open question slide, which has its own card in the slot.
  const question =
    activity?.type === 'poll' &&
    (activity.ask !== undefined || quick) &&
    current?.layout !== 'word-cloud' &&
    current?.layout !== 'open-text';
  const quickOpen = quick && !two && activity?.phase === 'open';
  const quizPhase = activity?.quiz?.phase;
  const quizOpened = quizPhase === 'open' || quizPhase === 'closed' || quizPhase === 'shown';
  const [bars, setBars] = useState<PollBarsSeen | null>(null);
  // A word cloud's or open question's card is open: the sideways chip says so.
  const [cardOpen, setCardOpen] = useState(false);
  // The slide's own countdown is a card where the waiting card would stand. Any other is a strip over the card that is
  // there, and never a ready one (C8): another slide's, or its own on a slide with something to answer.
  const countdown = state.countdown;
  const answering =
    current?.layout === 'word-cloud' ||
    current?.layout === 'open-text' ||
    activity !== null ||
    (current?.layout === 'qa' && state.room?.questions === 'open');
  const ownCountdown = countdown?.here && !answering ? countdown : undefined;
  const otherCountdown =
    countdown && !ownCountdown && countdown.state !== 'ready' ? countdown : undefined;
  // The slide's wheel takes the waiting card's place, with the headline the guest's slide has.
  const headline = (current?.slots as { headline?: unknown } | undefined)?.headline;
  const wheel = state.wheel && {
    wheel: state.wheel,
    headline: typeof headline === 'string' ? headline : undefined,
  };
  // Held sideways the chip stands in for both, unless the slide on the phone draws this countdown itself: not behind a
  // black screen, and not once its timer is removed.
  const drawn = countdown?.here && current?.timer !== undefined && !current.black;
  const chipCountdown = drawn ? undefined : (ownCountdown ?? otherCountdown);
  const pollBars: PollScreenSource =
    current &&
    activity &&
    choicePoll &&
    activity.phase !== 'draft' &&
    bars?.round === activity.round
      ? {
          slide: current.index,
          screen: {
            phase: activity.phase,
            number: activity.number,
            answered: bars.answered,
            counts: bars.counts,
            answerShown: activity.correct !== null,
            correct: activity.correct,
            pick: activity.pick,
            max: activity.max,
          },
        }
      : null;
  // In two panes the guest's answer comes first. With nothing to answer and no countdown of the slide's own, the files
  // over the activity card take the room there is and the area scrolls, so the tabs stay on the screen. Otherwise the
  // area is as tall as the files and the card, and a card that doesn't scroll by itself makes the page longer. A choice
  // poll's page is bounded already, and the wheel sets its own height.
  const heldRoom = answering || ownCountdown ? '' : wheel ? 'min-h-0' : 'min-h-28! [contain:size]';
  // In one pane the reactions and tabs are pinned over a slide's files. A field or Send of the open-text and word cloud
  // cards that takes the focus is scrolled clear of them, by the margin a file's Get has. The other cards have their own.
  const clearOfFoot =
    !two &&
    filesHere.length > 0 &&
    (current?.layout === 'open-text' || current?.layout === 'word-cloud');
  // The listen controller wraps the captions and the landscape layer; without a subtitles source there is nothing to
  // listen to and the page reads as off.
  const withListen = (node: ReactNode) =>
    captions ? (
      <ListenProvider
        captions={captions}
        setListening={setListening}
        audienceStatus={status}
        speakerName={view.presenterName}
        engine={engine}
        screenLock={screenLock}
      >
        {node}
      </ListenProvider>
    ) : (
      node
    );
  return (
    <main
      data-testid={GUEST_TEST_IDS.following}
      // In two panes a quick choice is held to the screen as a poll is: its answers scroll in the card.
      data-poll={choicePoll || (two && choiceCard) || undefined}
      // In two panes, files over something to answer, or the slide's countdown or wheel: the slide is smaller, so what is
      // under them is in view.
      data-files-first={
        (two && !choiceCard && filesHere.length > 0 && (answering || ownCountdown || wheel)) ||
        undefined
      }
      style={
        two ? ({ '--sw-right-pane': `${GUEST_RIGHT_PANE_WIDTH}px` } as CSSProperties) : undefined
      }
      className={
        two
          ? `grid ${styles.grid} min-h-0 gap-x-3 w-full max-w-full flex-1 overflow-x-hidden px-4 pt-4 pb-3`
          : // clip, not hidden: a scroll box of its own would stop the reactions and tabs sticking to the screen.
            'flex min-h-0 w-full max-w-full flex-1 flex-col gap-3 overflow-x-clip px-4 pt-4 pb-3 [@media(orientation:landscape)_and_(min-height:501px)]:mx-auto [@media(orientation:landscape)_and_(min-height:501px)]:max-w-[calc((100dvh_-_18rem)*16/9_+_2rem)] [@media(orientation:landscape)_and_(max-height:500px)]:items-center [@media(orientation:landscape)_and_(max-height:500px)]:justify-center [@media(orientation:landscape)_and_(max-height:500px)]:overflow-hidden [@media(orientation:landscape)_and_(max-height:500px)]:h-dvh [@media(orientation:landscape)_and_(max-height:500px)]:p-0 [@media(orientation:landscape)_and_(max-height:500px)]:[container-type:size]'
      }
    >
      <div className={two ? `${styles.head} mb-3 flex flex-col gap-3` : 'contents'}>
        <GuestFollowingHeader
          view={view}
          reconnecting={reconnecting}
          languageChip={landscape ? null : chip}
        />
        {/* Not over a poll on a phone: it speaks of the slide, which is hidden, and would push the reactions under the tabs.
            Nor over an open quick poll on a short portrait screen, which needs the room for its answers. */}
        <div
          className={`contents ${quickOpen ? '[@media(orientation:portrait)_and_(max-height:600px)]:hidden' : ''}`}
        >
          {!(choicePoll && !two) &&
            language?.banner &&
            picked &&
            picked.code !== language.translations.primary && (
              <LanguageBanner
                name={picked.name}
                // Where the deck has no slides in it, the app is in that language and the slides are not.
                slidesIn={
                  picked.slides === 'none' && primary ? languageName(primary.code, ui) : null
                }
                onChange={() => {
                  language.dismissBanner();
                  setSheetOpen(true);
                }}
              />
            )}
        </div>
      </div>
      {two && (
        <div
          aria-hidden
          data-testid={GUEST_TEST_IDS.paneRight}
          className={`${styles.right} pointer-events-none`}
        />
      )}
      {countdown && <CountdownAnnouncement countdown={countdown} />}
      <WheelAnnouncement wheel={state.wheel} slide={current?.index} />
      {withListen(
        <GuestQa code={code} state={state} status={status} presenter={view.presenterName}>
          {onQuestionWaiting && <QuestionWaiting onChange={onQuestionWaiting} />}
          <div data-testid={GUEST_TEST_IDS.paneLeft} className={two ? styles.left : 'contents'}>
            <PortraitHint
              putOff={
                state.activity?.ask != null ||
                state.activity?.quick != null ||
                // Every screen of a quiz's question: its card needs the room, closed and shown too.
                state.activity?.quiz?.stage === 'question' ||
                (choicePoll && state.activity?.phase === 'open') ||
                cardOpen
              }
            />
            {current ? (
              <>
                {/* The banner's containing block is the slide's box, not the inert slide itself (its Resume button must stay
                  reachable). In short landscape the wrapper vanishes and the main's size container is the block. */}
                <div
                  className={`relative w-full shrink-0 [@media(orientation:landscape)_and_(max-height:500px)]:contents ${two ? `${styles.slide}` : ''} ${
                    // Kept while its Resume banner is up, and in two panes, where there is room for both.
                    choicePoll && !two
                      ? '[@media(orientation:portrait),(min-height:501px)]:[&:not(:has(>[role=status]))]:hidden'
                      : ''
                  }`}
                >
                  <ResumeBanner />
                  <MirroredSlide
                    view={view}
                    current={current}
                    room={state.room}
                    dimmed={reconnecting}
                    small={!two && (cardOpen || (question && activity?.phase === 'open'))}
                    smaller={quickOpen}
                    lang={state.language?.code}
                    poll={pollBars}
                    quizOpened={quizOpened}
                    countdown={state.countdown}
                    wheel={state.wheel}
                  />
                </div>
                <LandscapeLayer
                  index={current.index}
                  count={current.count}
                  connected={!reconnecting}
                  progress={current.index / current.count}
                  languageChip={landscape ? chip : null}
                  notice={
                    landscape &&
                    (chipCountdown ? (
                      // One row, so neither chip can cover the other, nor the listening pill at its end.
                      <div className="pointer-events-none fixed inset-x-2 top-2 z-10 hidden items-start gap-2 [@media(orientation:landscape)_and_(max-height:500px)]:flex">
                        <PollChip state={state} cardOpen={cardOpen} inRow />
                        <CountdownChip countdown={chipCountdown} />
                        <ListeningRail room />
                      </div>
                    ) : (
                      <PollChip state={state} cardOpen={cardOpen} />
                    ))
                  }
                />
                {landscape && <PollChipSaid state={state} cardOpen={cardOpen} />}
              </>
            ) : (
              <div
                className={`relative w-full shrink-0 [@media(orientation:landscape)_and_(max-height:500px)]:contents ${two ? styles.slide : ''}`}
              >
                <ResumeBanner />
                <div
                  data-testid={GUEST_TEST_IDS.waitingForPresenter}
                  role="status"
                  className="grid aspect-video w-full shrink-0 place-items-center rounded-[10px] border border-white/10 bg-black/30 text-sm text-(--sw-night-2) [@media(orientation:landscape)_and_(max-height:500px)]:w-[min(100cqw,calc(100cqh*16/9))] [@media(orientation:landscape)_and_(max-height:500px)]:rounded-none"
                >
                  {t('Waiting for the presenter')}
                </div>
              </div>
            )}
            {current && (
              <div
                className={`flex items-center gap-2.5 text-[11px] text-(--sw-night-muted) [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? styles.prog : ''}`}
              >
                <span className="sr-only">
                  {t('Slide {index} of {count}', { index: current.index, count: current.count })}
                </span>
                <p data-testid={GUEST_TEST_IDS.progress} aria-hidden className="tabular-nums">
                  {`${current.index} / ${current.count}`}
                </p>
                <div
                  aria-hidden
                  className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10"
                >
                  <div
                    className="h-full bg-(--sw-accent-glow)"
                    style={{ width: `${(current.index / current.count) * 100}%` }}
                  />
                </div>
              </div>
            )}
            <div
              className={`order-2 flex flex-1 flex-col ${(question || ownCountdown || wheel || filesHere.length > 0) && !two ? '' : 'min-h-0'} [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${two ? `${styles.act} ${filesHere.length === 0 ? 'min-h-0' : choiceCard ? 'min-h-0 overflow-y-auto' : heldRoom && `overflow-y-auto ${heldRoom}`}` : ''}${clearOfFoot ? ' [&_:is(input,textarea,button)]:scroll-mb-[calc(var(--sw-covered,0px)+0.25rem)]' : ''}`}
              // A text area that takes the focus only has its caret scrolled into view, without the margin.
              onFocus={
                clearOfFoot
                  ? ({ target }) => {
                      if (target instanceof HTMLTextAreaElement)
                        target.scrollIntoView({ block: 'nearest' });
                    }
                  : undefined
              }
            >
              <SlideFilesCard code={code} files={filesHere} />
              {otherCountdown && <CountdownStrip countdown={otherCountdown} />}
              {current?.layout === 'word-cloud' ? (
                <WordCard
                  key={current.index}
                  code={code}
                  slide={current.index}
                  status={status}
                  presenter={view.presenterName}
                  onOpen={setCardOpen}
                />
              ) : current?.layout === 'open-text' ? (
                <OpenAnswerCard
                  key={current.index}
                  code={code}
                  slide={current.index}
                  status={status}
                  presenter={view.presenterName}
                  onOpen={setCardOpen}
                />
              ) : (
                <ActivitySlot
                  code={code}
                  activity={state.activity}
                  slide={current?.index}
                  qaSlide={current?.layout === 'qa'}
                  countdown={ownCountdown}
                  wheel={wheel}
                  status={status}
                  presenter={view.presenterName}
                  onPollBars={setBars}
                  onPollPicked={onPollPicked}
                  questionScroll={two ? 'own' : 'page'}
                />
              )}
            </div>
          </div>
          {/* Left out over an open quick poll on a short portrait screen, as the banner is. */}
          <div
            className={
              two
                ? `${styles.note} empty:hidden mb-3`
                : `contents ${quickOpen ? '[@media(orientation:portrait)_and_(max-height:600px)]:hidden' : ''}`
            }
          >
            {language && primary && (
              <FallbackNote
                lines={language.fallbackLines}
                primary={languageName(primary.code, ui)}
              />
            )}
          </div>
          {captions && (
            <div className={two ? `${styles.cap} mb-3 flex min-h-0 flex-col` : 'contents'}>
              <GuestCaptions code={code} source={captions} />
            </div>
          )}
        </GuestQa>,
      )}
      {language && sheetOpen && (
        <LanguageSheet
          translations={language.translations}
          current={language.current}
          presenter={view.presenterName}
          onPick={language.pick}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </main>
  );
}
