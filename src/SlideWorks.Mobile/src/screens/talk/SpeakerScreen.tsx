import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '@slideworks/core/client';
import { signedInKey } from '../../queries/queryClient';
import { useCaptionsController } from '../../captions/useCaptionsController';
import { nextPosition, previousPosition, type Position } from '../../speaker/navigate';
import { useSpeakerLayoutPick } from '../../speaker/useSpeakerLayoutPick';
import { useSpeakerSession } from '../../speaker/useSpeakerSession';
import { useLayoutSize } from '../../layout/useLayoutSize';
import { useModelStore } from '../../speech/models/useModelStore';
import { useTheme, type Theme } from '../../theme';
import { Screen } from '../../ui';
import { ActionRow } from './parts/ActionRow';
import { ControlBanner } from './parts/ControlBanner';
import { NavButtons } from './parts/NavButtons';
import { NextRow } from './parts/NextRow';
import { PresenterView } from './parts/PresenterView';
import { Notes } from './parts/Notes';
import { ResumeBanner } from './parts/ResumeBanner';
import { SetupSheet } from './parts/SetupSheet';
import { NextPicture, SlideView } from './parts/SlideView';
import { SlidesSheet } from './parts/SlidesSheet';
import { StatusBar } from './parts/StatusBar';
import { SubtitlesSheet } from './parts/SubtitlesSheet';
import { Ticker } from './parts/Ticker';
import { listenLanguages } from './listenLanguages';
import { talkTestIds } from './testIds';
import type { CorrectionsView } from './parts/props';

// GET /api/decks/{id}/corrections (deck-corrections.json): only the list is read here; the owner edits it on the web.
type DeckCorrectionsResponse = { corrections: CorrectionsView['items'] };

type Sheet = 'slides' | 'subtitles' | 'setup' | null;

// The speaker's screen: one session, one captions controller and the model store, placed into the parts. Every part
// takes props only. While another phone holds control, the banner shows and the navigation and actions are disabled.
export function SpeakerScreen({ deckId }: { deckId: string }) {
  const styles = stylesFor(useTheme());
  const session = useSpeakerSession(deckId);
  const controller = useCaptionsController(session);
  const models = useModelStore();
  const { unfolded, wide } = useLayoutSize();
  const { pick } = useSpeakerLayoutPick();
  const captions = useSyncExternalStore(controller.subscribe, controller.snapshot);
  const statuses = useSyncExternalStore(models.subscribe, models.statuses);
  const corrections = useQuery({
    queryKey: signedInKey('corrections', deckId),
    queryFn: () =>
      api.get<DeckCorrectionsResponse>(`/api/decks/${encodeURIComponent(deckId)}/corrections`),
  });
  const correctionsView: CorrectionsView = {
    status: corrections.isError ? 'failed' : corrections.data ? 'ready' : 'loading',
    items: corrections.data?.corrections ?? [],
  };
  const [sheet, setSheet] = useState<Sheet>(null);
  // Before captions start, the Subtitles button opens setup; once they leave off/needsSetup (Start pressed), setup
  // closes so the speaker sees speaker mode with the ticker (C5, mockup screen 7). A start that falls back to
  // off/needsSetup with an error (mic denied, engine failure) reopens setup, where the error is drawn (D10).
  const notStarted = captions.state === 'off' || captions.state === 'needsSetup';
  const failed = captions.error !== null;
  const wasNotStarted = useRef(notStarted);
  useEffect(() => {
    if (wasNotStarted.current && !notStarted)
      setSheet((current) => (current === 'setup' ? null : current));
    else if (!wasNotStarted.current && notStarted)
      // Stopped, or a start that failed (D11): the Subtitles sheet closes; an error reopens setup (D10).
      setSheet((current) => (failed ? 'setup' : current === 'subtitles' ? null : current));
    wasNotStarted.current = notStarted;
  }, [notStarted, failed]);
  // Counts up when the deck's view is replaced after it first loaded, so the pictures reload their pages.
  const [reloadKey, setReloadKey] = useState(0);
  const lastView = useRef(session.view);
  useEffect(() => {
    if (lastView.current !== null && session.view !== lastView.current)
      setReloadKey((key) => key + 1);
    lastView.current = session.view;
  }, [session.view]);
  const slides = session.view?.slides;
  const stepCounts = useMemo(() => (slides ?? []).map((slide) => slide.steps), [slides]);
  const deepDives = useMemo(
    () => new Set((slides ?? []).filter((slide) => slide.deepDive).map((slide) => slide.number)),
    [slides],
  );

  if (session.status === 'notFound') {
    return (
      <View testID={talkTestIds.root} style={styles.centred}>
        <Text testID={talkTestIds.notYours} style={styles.message}>
          This talk isn&apos;t yours or no longer exists.
        </Text>
      </View>
    );
  }

  const { view, state } = session;
  if (view === null || state === null) {
    return (
      <View testID={talkTestIds.root} style={styles.centred}>
        <ActivityIndicator testID={talkTestIds.connecting} />
      </View>
    );
  }

  const total = view.slides.length;
  const current = view.slides[state.slide - 1];
  const next = view.slides[state.slide];
  const partName = current?.part ? (view.parts[current.part - 1]?.name ?? null) : null;
  const inControl = session.control.mine;
  // Moving slides needs this phone in control and the connection live: while reconnecting a tap would fail silently.
  const canNavigate = inControl && session.status === 'live';
  const available = listenLanguages(models.manifest(), statuses);
  const pos: Position = { slide: state.slide, step: state.step };
  const skip = state.skipDeepDives;
  const forward = nextPosition(pos, stepCounts, deepDives, skip);
  const back = previousPosition(pos, stepCounts, deepDives, skip);
  const open = (which: Sheet) => () => setSheet(which);
  const close = () => setSheet(null);
  // Each opening lists the mics again, so one connected since shows up.
  const openSubtitles = () => {
    controller.listMicrophones();
    setSheet(notStarted ? 'setup' : 'subtitles');
  };

  const status = (
    <StatusBar
      title={view.title}
      slide={state.slide}
      total={total}
      partName={partName}
      timer={state.timer}
      talkMinutes={state.talkMinutes}
      connection={session.status}
      captions={captions.state}
      reading={session.reading}
      disabled={!inControl}
      onToggleTimer={() => session.timer(state.timer.state === 'running' ? 'pause' : 'resume')}
      onOpenSubtitles={openSubtitles}
    />
  );
  const banners = (
    <>
      {!inControl && session.control.name !== null && (
        <ControlBanner
          name={session.control.name}
          onTakeControl={() => void session.takeControl()}
        />
      )}
      {captions.pausedBy === 'leftApp' && (
        <ResumeBanner disabled={!inControl} onResume={() => void controller.resume()} />
      )}
    </>
  );
  const slide = (
    <SlideView
      deckId={deckId}
      slide={state.slide}
      step={state.step}
      black={state.black}
      title={current?.headline || null}
      reloadKey={reloadKey}
    />
  );
  const nextRow = (
    <NextRow
      picture={<NextPicture deckId={deckId} slide={state.slide + 1} />}
      headline={next === undefined ? null : `slide ${state.slide + 1} · ${next.headline}`}
      last={next === undefined}
    />
  );
  const notes = <Notes notes={current?.notes ?? null} />;
  const ticker = (
    <Ticker
      text={captions.ticker}
      queued={captions.queued}
      offline={captions.state === 'offline'}
    />
  );
  const nav = (
    <NavButtons
      canBack={back !== pos}
      canForward={forward !== pos}
      disabled={!canNavigate}
      onBack={() => session.move(back)}
      onForward={() => session.move(forward)}
    />
  );
  const actions = (
    <ActionRow
      black={state.black}
      skipDeepDives={state.skipDeepDives}
      joinBar={session.joinBar}
      captions={captions.state}
      disabled={!inControl}
      onToggleBlack={() => session.move({ black: !state.black })}
      onToggleJoinBar={() => void session.setJoinBar(!session.joinBar)}
      onToggleSkipDeepDives={() => session.move({ skipDeepDives: !state.skipDeepDives })}
      onOpenSlides={open('slides')}
      onOpenSubtitles={openSubtitles}
    />
  );
  // On an unfolded screen the pick chooses the presenter view or the phone layout in a centred column (D3, D11);
  // phones and covers are the phone layout as built.
  const presenter = unfolded && pick === 'presenter';

  return (
    <>
      {presenter ? (
        <Screen testID={talkTestIds.root}>
          <PresenterView
            wide={wide}
            status={status}
            banners={banners}
            slide={slide}
            next={nextRow}
            notes={notes}
            ticker={ticker}
            nav={nav}
            actions={actions}
          />
        </Screen>
      ) : (
        <Screen testID={talkTestIds.root} column>
          {status}
          {banners}
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
            {slide}
            {nextRow}
            {notes}
          </ScrollView>
          {ticker}
          {nav}
          {actions}
        </Screen>
      )}
      <SlidesSheet
        visible={sheet === 'slides'}
        slides={view.slides}
        current={state.slide}
        disabled={!canNavigate}
        onPick={(change) => {
          session.move(change);
          close();
        }}
        onClose={close}
      />
      <SubtitlesSheet
        visible={sheet === 'subtitles'}
        captions={captions}
        available={available}
        reading={session.reading}
        bigScreen={session.bigScreen}
        screenLanguage={session.screenLanguage}
        screenLanguages={session.screenLanguages}
        corrections={correctionsView}
        disabled={!inControl}
        onStart={() => void controller.start()}
        onPause={() => void controller.pause()}
        onResume={() => void controller.resume()}
        onStop={() => void controller.stop()}
        onSetListening={controller.setListening}
        onSetKeepTranscript={controller.setKeepTranscript}
        onSetBigScreen={(on) => void session.setBigScreen(on)}
        onSetScreenLanguage={(language) => void session.setScreenLanguage(language)}
        onSetMicrophone={controller.setMicrophone}
        onOpenSetup={open('setup')}
        onClose={close}
      />
      <SetupSheet
        visible={sheet === 'setup'}
        models={models.manifest()}
        statuses={statuses}
        listening={captions.listening}
        available={available}
        mic={captions.mic}
        microphone={captions.microphone}
        microphones={captions.microphones}
        keepTranscript={captions.keepTranscript}
        error={captions.error}
        disabled={!inControl}
        onDownload={(ids, options) => void models.download(ids, options)}
        onCancel={(id) => void models.cancel(id)}
        onSetListening={controller.setListening}
        onSetKeepTranscript={controller.setKeepTranscript}
        onSetMicrophone={controller.setMicrophone}
        onStart={() => void controller.start()}
        onClose={close}
      />
    </>
  );
}

function stylesFor({ colors, space, type }: Theme) {
  return StyleSheet.create({
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.md,
      padding: space.lg,
      backgroundColor: colors.background,
    },
    scroll: { flex: 1 },
    body: { flexGrow: 1, gap: space.sm },
    message: { ...type.body, color: colors.muted, textAlign: 'center' },
  });
}
