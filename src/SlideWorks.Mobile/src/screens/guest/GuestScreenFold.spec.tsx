import { act, fireEvent, screen } from '@testing-library/react-native';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { fakeLiveSpeech } from '../../test-support/listen/FakeLiveSpeech';
import { renderScreen } from '../../test-support/renderScreen';
import type { DeviceName } from '../../test-support/deviceSizes';
import * as hubRelayModule from '../../guest/hubRelay';
import { HOSTED_SERVER } from '../../links';
import { listenSheetTestIds } from '../../listen/listenSheetTestIds';
import { listenTestIds } from '../../listen/testIds';
import { miniPlayerTestIds } from '../../listen/MiniPlayer';
import { createPageSink } from './GuestPageView';
import { GuestScreen } from './GuestScreen';
import { guestScreenTestIds } from './testIds';

// Folding, unfolding and turning the phone change the window and nothing else (D8, AC 11): the page, the hub relay and
// the voice carry on. GuestScreen.spec.tsx has the immersion cases; they are not repeated here.
const code = '123456';
const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });
const pageUrl = `${HOSTED_SERVER}/${code}`;

jest.mock('../../guest/hubRelay', () => {
  const actual = jest.requireActual('../../guest/hubRelay');
  return { ...actual, createHubRelay: jest.fn(actual.createHubRelay) };
});

type PageHooks = {
  propsOf(target: string | number): { onLoadEnd(): void; onError(): void };
  emitMessage(data: string, target: string, url?: string): void;
};
const webview = (jest.requireMock('react-native-webview') as { __test: PageHooks }).__test;
const fromPage = (message: object) =>
  webview.emitMessage(JSON.stringify(message), guestScreenTestIds.pageHost, pageUrl);

const thai = {
  id: 'th-1',
  name: 'Kanya',
  locale: 'th-TH',
  quality: 'default' as const,
  needsDownload: false,
  requiresNetwork: false,
};

const line = {
  type: 'caption',
  seq: 1,
  kind: 'final',
  lang: 'th',
  from: 'en',
  text: 'สวัสดีทุกคน.',
  translated: true,
  slide: 3,
  revision: 0,
};

// Joins a live talk on `device`, loads the page and starts listening in Thai with one line being read.
async function listeningOn(device: DeviceName) {
  fakeLiveSpeech.__test.state.voices = [thai];
  const hub = fakeHub();
  hub.respond('JoinAudience', live);
  fakeApi({ [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
  const view = await renderScreen(
    <GuestScreen code={code} liveSpeech={fakeLiveSpeech} sink={createPageSink()} />,
    { device },
  );
  await screen.findByTestId(guestScreenTestIds.pageHost);
  await act(async () => webview.propsOf(guestScreenTestIds.pageHost).onLoadEnd());
  await act(async () => {
    fromPage({ type: 'language', language: 'th', showsListen: true });
    fromPage({ type: 'guestLayout', layout: 'two' });
    hub.emit('audienceEvent', {
      type: 'captionsState',
      state: 'live',
      pausedBy: null,
      listening: ['en'],
      speakerName: 'Sam',
    });
  });
  await act(async () => fromPage({ type: 'listenTapped' }));
  await fireEvent.press(await screen.findByTestId(listenSheetTestIds.start));
  await act(async () => hub.emit('audienceEvent', line));
  return { view, hub };
}

const disposals: jest.Mock[] = [];
beforeEach(() => {
  disposals.length = 0;
  const actual = jest.requireActual('../../guest/hubRelay');
  (hubRelayModule.createHubRelay as jest.Mock).mockImplementation((...args) => {
    const relay = actual.createHubRelay(...args);
    const dispose = jest.fn(relay.dispose);
    disposals.push(dispose);
    return { ...relay, dispose };
  });
});

// The page, the relay and the voice as a fold found them.
function snapshot() {
  const speech = fakeLiveSpeech.__test.state;
  return { callsToTheVoice: [...speech.calls], reading: speech.current?.id };
}

function expectOnePageAndRelay() {
  expect(() => webview.propsOf(0)).not.toThrow();
  expect(() => webview.propsOf(1)).toThrow();
  expect(disposals).toHaveLength(1);
  expect(disposals[0]).not.toHaveBeenCalled();
}

describe('GuestScreen on a fold', () => {
  it('GuestScreen_WhenUnfoldedWhileListening_ShouldKeepThePageAndTheVoice', async () => {
    const { view } = await listeningOn('duoCover');
    expect(fakeLiveSpeech.__test.state.current).not.toBeNull();
    const before = snapshot();
    for (const at of ['duoOpen', 'duoUpright'] as const) {
      await view.rerenderAt(at);
      expectOnePageAndRelay();
      expect(snapshot()).toEqual(before);
      expect(screen.getByTestId(listenTestIds.miniPlayer)).toBeOnTheScreen();
    }
  });

  it('GuestScreen_WhenFoldedWhileListening_ShouldKeepThePageAndTheVoice', async () => {
    const { view } = await listeningOn('duoOpen');
    const before = snapshot();
    await view.rerenderAt('duoCover');
    expectOnePageAndRelay();
    expect(snapshot()).toEqual(before);
    expect(screen.getByTestId(miniPlayerTestIds.label)).toHaveTextContent(/Kanya/);
  });

  it('AppListenSheet_WhenDuoOpen_ShouldOpenOnTheRight', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({
      [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }),
    });
    await renderScreen(
      <GuestScreen code={code} liveSpeech={fakeLiveSpeech} sink={createPageSink()} />,
      { device: 'duoOpen' },
    );
    await screen.findByTestId(guestScreenTestIds.pageHost);
    await act(async () => webview.propsOf(guestScreenTestIds.pageHost).onLoadEnd());
    await act(async () => {
      fromPage({ type: 'language', language: 'th', showsListen: true });
      fromPage({ type: 'listenTapped' });
    });
    expect(await screen.findByTestId(`${listenTestIds.sheet}-panel-side`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`${listenTestIds.sheet}-panel-bottom`)).toBeNull();
  });

  it('GuestScreen_WhenPageFailsWhileUnfolded_ShouldOfferTryAgain', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({
      [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }),
    });
    await renderScreen(
      <GuestScreen code={code} liveSpeech={fakeLiveSpeech} sink={createPageSink()} />,
      { device: 'duoOpen' },
    );
    await screen.findByTestId(guestScreenTestIds.pageHost);
    await act(async () => webview.propsOf(guestScreenTestIds.pageHost).onError());
    await fireEvent.press(await screen.findByTestId(guestScreenTestIds.retry));
    // A fresh page is loading in its place.
    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(screen.queryByTestId(guestScreenTestIds.retry)).toBeNull();
  });

  it('GuestScreen_WhenVoiceFailsWhileFolding_ShouldKeepTheListenStatus', async () => {
    const { view } = await listeningOn('duoOpen');
    const startsBefore = fakeLiveSpeech.__test.state.calls.filter((c) => c === 'startSession');
    // The voice reports its failure while the fold is in flight.
    const folding = view.rerenderAt('duoCover');
    // rerenderAt holds an act() scope open, so the failure goes in without a second one.
    fakeLiveSpeech.__test.emit('sessionEnded', { reason: 'ended' });
    await folding;
    // The status is the one the voice reported, shown once, and the fold did not start a session again.
    expect(screen.getAllByTestId(miniPlayerTestIds.label)).toHaveLength(1);
    expect(screen.getByTestId(miniPlayerTestIds.label)).toHaveTextContent(/^Paused/);
    expect(fakeLiveSpeech.__test.state.calls.filter((c) => c === 'startSession')).toEqual(
      startsBefore,
    );
    expectOnePageAndRelay();
  });

  it('GuestScreen_WhenFolded_ShouldShowNothingNew', async () => {
    const { view } = await listeningOn('duoOpen');
    const texts = () =>
      screen
        .queryAllByText(/./)
        .map((node) => String(node.props.children))
        .sort();
    const before = texts();
    await view.rerenderAt('duoCover');
    expect(texts()).toEqual(before);
    expect(screen.queryByTestId(listenTestIds.headphonesToast)).toBeNull();
  });
});
