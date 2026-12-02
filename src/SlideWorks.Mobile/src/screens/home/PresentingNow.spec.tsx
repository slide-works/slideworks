import { act, fireEvent, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { links } from '../../links';
import { SESSION_KEY } from '../../session/sessionStore';
import { aPresentationJoined } from '../../test-support/builders';
import { fakeHub } from '../../test-support/fakeHub';
import { aLivePresentation, liveSamples } from '../../test-support/liveSpeech/builders';
import { fakeModelStore } from '../../test-support/liveSpeech/fakes';
import { mockStorage } from '../../test-support/nativeMocks';
import { renderApp } from '../../test-support/renderApp';
import { renderScreen } from '../../test-support/renderScreen';
import { signedInApi } from '../../test-support/signedInApi';
import type { ModelStatus } from '../../speech/models/types';
import { presentingTestIds } from './presentingTestIds';
import { PresentingNow, SpeechModelsRow } from './PresentingNow';
import { View } from 'react-native';

const origin = 'https://slides.example.org';
const signedIn = { origin, email: 'sam@example.com', secret: 'swd_secret' };

function signIn() {
  mockStorage.secure.set(SESSION_KEY, JSON.stringify({ origin, secret: signedIn.secret }));
}

const first = aLivePresentation({
  deckId: 'live1',
  title: 'Ship smaller',
  slide: 8,
  inControl: 'Sam Lee',
});
const second = aLivePresentation({
  deckId: 'live2',
  title: 'Q4 review',
  slide: 3,
  inControl: null,
  windows: [
    { role: 'presenter', label: 'Chrome on Windows' },
    { role: 'audience', label: 'Projector' },
    { role: 'audience', label: 'Lobby' },
  ],
});

const status = (overrides: Partial<ModelStatus>): ModelStatus => ({
  id: 'm',
  purpose: 'stt',
  lang: 'en',
  state: 'ready',
  bytes: 1,
  receivedBytes: 1,
  error: null,
  ...overrides,
});

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });
}

function Foot() {
  return (
    <View>
      <PresentingNow focused />
      <SpeechModelsRow />
    </View>
  );
}

describe('Presenting now', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('PresentingNow_WhenNoneLive_ShouldShowEmptyState', async () => {
    signIn();
    signedInApi({ 'GET /api/presentations': { presentations: [] } });
    await renderScreen(<Foot />);

    expect(await screen.findByTestId(presentingTestIds.empty)).toHaveTextContent(
      "Open a deck's presenter view on your laptop and it shows up here.",
    );
  });

  it('PresentingNow_WhenAppReturnsToForeground_ShouldReRead', async () => {
    signIn();
    const api = signedInApi({ 'GET /api/presentations': { presentations: [] } });
    let onChange: (state: AppStateStatus) => void = () => undefined;
    const original = AppState.addEventListener;
    AppState.addEventListener = ((type: string, listener: (state: AppStateStatus) => void) => {
      if (type === 'change') onChange = listener;
      return { remove: () => undefined };
    }) as typeof AppState.addEventListener;
    await renderScreen(<Foot />);
    await screen.findByTestId(presentingTestIds.empty);
    api.set({ 'GET /api/presentations': { presentations: [first] } });

    await act(async () => onChange('background'));
    expect(api.callsTo('GET /api/presentations')).toHaveLength(1);
    await act(async () => onChange('active'));

    expect(await screen.findByTestId(presentingTestIds.row('live1'))).toBeOnTheScreen();
    expect(api.callsTo('GET /api/presentations')).toHaveLength(2);
    AppState.addEventListener = original;
  });

  it('PresentingNow_WhenHomeStaysOpen_ShouldPickUpANewLiveTalk', async () => {
    jest.useFakeTimers();
    signIn();
    const api = signedInApi({ 'GET /api/presentations': { presentations: [] } });
    await renderScreen(<Foot />);
    await settle();
    expect(screen.getByTestId(presentingTestIds.empty)).toBeOnTheScreen();
    api.set({ 'GET /api/presentations': { presentations: [first] } });

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    await settle();

    expect(screen.getByTestId(presentingTestIds.row('live1'))).toBeOnTheScreen();
  });

  it('PresentingNow_WhenHomeIsNotFocused_ShouldNotReRead', async () => {
    jest.useFakeTimers();
    signIn();
    const api = signedInApi({ 'GET /api/presentations': { presentations: [] } });
    await renderScreen(<PresentingNow focused={false} />);
    await settle();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(15000);
    });

    expect(api.callsTo('GET /api/presentations')).toHaveLength(1);
  });

  it('SpeechModelsRow_WhenThaiMissing_ShouldSummariseStatuses', async () => {
    signIn();
    signedInApi({ 'GET /api/presentations': { presentations: [] } });
    const store = fakeModelStore(
      [],
      [
        status({ id: 'en', lang: 'en', state: 'ready' }),
        status({ id: 'th', lang: 'th', state: 'missing' }),
        status({ id: 'vad', purpose: 'vad', lang: null, state: 'ready' }),
      ],
    );
    await renderScreen(<Foot />, { liveSpeech: { modelStore: store } });

    await screen.findByTestId(presentingTestIds.speechModelsRow);
    expect(screen.getByTestId(presentingTestIds.speechModelsRow)).toHaveTextContent(
      /Speech modelsEnglish ready · ไทย not downloaded/,
    );
    // The summary follows the store.
    await act(async () =>
      store.set([status({ id: 'en', lang: 'en' }), status({ id: 'th', lang: 'th' })]),
    );
    expect(screen.getByTestId(presentingTestIds.speechModelsRow)).toHaveTextContent(
      /Speech modelsEnglish ready · ไทย ready/,
    );
  });

  it('SpeechModelsRow_WhenIntlDisplayNamesMissing_ShouldNameLanguagesFromTheFallbackTable', async () => {
    signIn();
    signedInApi({ 'GET /api/presentations': { presentations: [] } });
    const store = fakeModelStore(
      [],
      [status({ id: 'en', lang: 'en' }), status({ id: 'th', lang: 'th', state: 'missing' })],
    );
    const intl = Intl as { DisplayNames?: unknown };
    const original = intl.DisplayNames;
    intl.DisplayNames = undefined;
    try {
      await renderScreen(<Foot />, { liveSpeech: { modelStore: store } });

      await screen.findByTestId(presentingTestIds.speechModelsRow);
      expect(screen.getByTestId(presentingTestIds.speechModelsRow)).toHaveTextContent(
        /Speech modelsEnglish ready · ไทย not downloaded/,
      );
    } finally {
      intl.DisplayNames = original;
    }
  });

  // One renderApp per file: a second one in the same file meets the first one's persisted query cache and router.
  it('PresentingNow_WhenTwoLive_ShouldListBothAndOpenTalk', async () => {
    fakeHub().respond('JoinPresentation', aPresentationJoined());
    await renderApp({
      url: links.home(),
      api: signedInApi({
        'POST /api/decks/live1/speaker-view': liveSamples.speakerViewToken,
        'POST /api/decks/live2/speaker-view': liveSamples.speakerViewToken,
        'GET /api/presentations': { presentations: [first, second] },
      }),
      signedIn,
    });
    await settle();
    await screen.findByTestId(presentingTestIds.row('live1'));
    expect(screen.getByTestId(presentingTestIds.rowTitle('live1'))).toHaveTextContent(
      'Ship smaller',
    );
    expect(screen.getByTestId(presentingTestIds.rowSlide('live1'))).toHaveTextContent(
      'On your laptop · slide 8 · 0 guests',
    );
    expect(screen.getByTestId(presentingTestIds.rowInControl('live1'))).toHaveTextContent(
      'Sam Lee is presenting',
    );
    expect(screen.getByTestId(presentingTestIds.rowTitle('live2'))).toHaveTextContent('Q4 review');
    expect(screen.getByTestId(presentingTestIds.rowSlide('live2'))).toHaveTextContent(
      'On your laptop · slide 3 · 2 guests',
    );
    expect(screen.queryByTestId(presentingTestIds.rowInControl('live2'))).toBeNull();
    expect(screen.getByTestId(presentingTestIds.rowLive('live2'))).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(presentingTestIds.row('live2')));
    await settle();

    expect(screen).toHavePathname(String(links.talk('live2')));
  });
});
