import { useState } from 'react';
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderScreen } from '../../test-support/renderScreen';
import { joinTestIds } from '../join/testIds';
import * as connectionContext from '../../guest/GuestConnectionContext';
import * as listenProviderModule from '../../listen/AppListenProvider';
import { listenTestIds } from '../../listen/testIds';
import * as hubRelayModule from '../../guest/hubRelay';
import { useKeepAwake } from 'expo-keep-awake';
import { Linking } from 'react-native';
import { HOSTED_SERVER } from '../../links';
import { guestKey } from '../../guest/guestStore';
import { mockStorage } from '../../test-support/nativeMocks';
import { createPageSink, type PageSink } from './GuestPageView';
import { GuestScreen } from './GuestScreen';
import { useGuestImmersion } from './useGuestImmersion';
import { guestScreenTestIds } from './testIds';

const code = '123456';
const joinRoute = `GET /api/join/${code}`;
const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });

const screenFor = (sink: PageSink = createPageSink()) => (
  <GuestScreen code={code} liveSpeech={null} sink={sink} />
);

jest.mock('../../guest/hubRelay', () => {
  const actual = jest.requireActual('../../guest/hubRelay');
  return { ...actual, createHubRelay: jest.fn(actual.createHubRelay) };
});

jest.mock('../../guest/GuestConnectionContext', () => {
  const actual = jest.requireActual('../../guest/GuestConnectionContext');
  return { ...actual, useGuestConnectionHandle: jest.fn(actual.useGuestConnectionHandle) };
});
jest.mock('../../listen/AppListenProvider', () => {
  const actual = jest.requireActual('../../listen/AppListenProvider');
  return { ...actual, AppListenProvider: jest.fn(actual.AppListenProvider) };
});
type PageHooks = {
  propsOf(target: string | number): {
    source: unknown;
    injectedJavaScriptBeforeContentLoaded: string;
    pointerEvents?: string;
    onLoadEnd(): void;
    onError(): void;
  };
  callsFor(target: string | number): { method: string; payload: string }[];
  emitMessage(data: string, target: string, url?: string): void;
  requestNavigation(url: string, target: string): boolean;
};
const webview = (jest.requireMock('react-native-webview') as { __test: PageHooks }).__test;

describe('GuestScreen', () => {
  it('GuestConnectionProvider_WhenLobbyRelayAndListenRead_ShouldGetTheSameConnection', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    const relayCalls = (hubRelayModule.createHubRelay as jest.Mock).mock.calls;
    const lobbyReads = (connectionContext.useGuestConnectionHandle as jest.Mock).mock.results;
    const listenCalls = (listenProviderModule.AppListenProvider as jest.Mock).mock.calls;
    relayCalls.length = 0;
    lobbyReads.length = 0;
    listenCalls.length = 0;
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);

    const seen = new Set<unknown>([
      ...lobbyReads.map((read) => read.value),
      ...relayCalls.map((call) => call[0]),
      ...listenCalls.map((call) => call[0].connection),
    ]);
    expect(relayCalls.length).toBeGreaterThan(0);
    expect(lobbyReads.length).toBeGreaterThan(0);
    expect(listenCalls.length).toBeGreaterThan(0);
    expect(seen.size).toBe(1);
  });

  it('GuestScreen_WhenReplacedOrUnmounted_ShouldDisposeItsRelay', async () => {
    const disposed: jest.Mock[] = [];
    const actual = jest.requireActual('../../guest/hubRelay');
    (hubRelayModule.createHubRelay as jest.Mock).mockImplementation((...args) => {
      const relay = actual.createHubRelay(...args);
      const dispose = jest.fn(relay.dispose);
      disposed.push(dispose);
      return { ...relay, dispose };
    });
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    let replaceSink: () => void = () => undefined;
    function Harness() {
      const [sink, setSink] = useState(createPageSink);
      replaceSink = () => setSink(createPageSink());
      return <GuestScreen code={code} liveSpeech={null} sink={sink} />;
    }
    const view = await renderScreen(<Harness />);
    expect(disposed).toHaveLength(1);
    expect(disposed[0]).not.toHaveBeenCalled();

    // A new sink replaces the relay: the old one is disposed, the new one is not.
    await act(async () => replaceSink());
    expect(disposed).toHaveLength(2);
    expect(disposed[0]).toHaveBeenCalledTimes(1);
    expect(disposed[1]).not.toHaveBeenCalled();

    await act(async () => view.unmount());
    expect(disposed[1]).toHaveBeenCalledTimes(1);
  });

  it('GuestScreen_WhenJoined_ShouldMountListenProviderAndPlayer', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    // The sheets, the mini player and the toast read the listen controller: they throw without its provider.
    await renderScreen(screenFor());

    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(screen.getByTestId(joinTestIds.title)).toHaveTextContent('Ship smaller');
    // The listen sheet is in the tree (it throws without the AppListenProvider above it, and renders the better-voice
    // sheet itself). The idle mini player and toast draw nothing.
    expect(screen.getByTestId(listenTestIds.sheet)).toBeOnTheScreen();
    // One hub connection for the whole screen.
    expect(hub.builds).toBe(1);
  });

  it('GuestScreen_WhenRefused_ShouldShowJoinScreensRefusal', async () => {
    const hub = fakeHub();
    fakeApi({ [joinRoute]: { status: 404, body: { error: 'no_session' } } });
    await renderScreen(screenFor());

    expect(await screen.findByTestId(joinTestIds.noSession)).toHaveTextContent(/123 456/);
    expect(screen.queryByTestId(guestScreenTestIds.pageHost)).toBeNull();
    expect(hub.builds).toBe(0);
  });

  const pageUrl = `${HOSTED_SERVER}/en/${code}`;
  const webViewProps = () => webview.propsOf(guestScreenTestIds.pageHost);
  const pageCalls = () => webview.callsFor(guestScreenTestIds.pageHost);
  const fromPage = (message: object, url = pageUrl) =>
    webview.emitMessage(JSON.stringify(message), guestScreenTestIds.pageHost, url);
  const joinLive = () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    return hub;
  };

  it('GuestPageView_WhenPhoneIsZhTw_ShouldOpenZhHantPath', async () => {
    joinLive();
    await renderScreen(screenFor(), { lang: 'zh-TW' });

    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(webViewProps().source).toMatchObject({ uri: `${HOSTED_SERVER}/zh-hant/${code}` });
  });

  it('GuestPageView_WhenPhoneIsThai_ShouldOpenThPath', async () => {
    joinLive();
    await renderScreen(screenFor(), { lang: 'th-TH' });

    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(webViewProps().source).toMatchObject({ uri: `${HOSTED_SERVER}/th/${code}` });
  });

  it('GuestScreen_WhenJoined_ShouldLoadGuestPageWithGuestHeaders', async () => {
    const guestId = '0123456789abcdef0123456789abcdef';
    mockStorage.kv.set(
      guestKey(HOSTED_SERVER),
      JSON.stringify({ id: guestId, lastUsedAt: Date.now() }),
    );
    joinLive();
    await renderScreen(screenFor());

    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(webViewProps().source).toEqual({
      uri: pageUrl,
      headers: { 'X-SlideWorks-Client': 'app', 'X-SlideWorks-Guest': guestId },
    });
    expect(webViewProps().injectedJavaScriptBeforeContentLoaded).toContain(
      'window.slideWorksApp = { bridge: 1 }',
    );
    // The page is hidden until it has loaded; the join states stay in view meanwhile.
    expect(screen.getByTestId(joinTestIds.title)).toBeOnTheScreen();
    // Hidden, it must not cover the offline Retry with touches.
    expect(webViewProps().pointerEvents).toBe('none');
    await act(async () => webViewProps().onLoadEnd());
    expect(screen.queryByTestId(joinTestIds.title)).toBeNull();
    expect(webViewProps().pointerEvents).toBe('auto');
  });

  it('GuestScreen_WhenPageMessageArrives_ShouldRouteIt', async () => {
    joinLive();
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);

    // A hub message from the page reaches the relay, whose answer comes back to the page through the sink.
    await act(async () => fromPage({ type: 'hub.start', gen: 7, id: 1 }));
    expect(pageCalls().map((call: { payload: string }) => JSON.parse(call.payload))).toEqual([
      { type: 'hub.started', gen: 7, id: 1 },
    ]);

    // A message from another origin is ignored.
    await act(async () =>
      fromPage({ type: 'hub.start', gen: 8, id: 2 }, 'https://elsewhere.example/x'),
    );
    expect(pageCalls()).toHaveLength(1);
  });

  it('GuestPageView_WhenSinkGivenMessage_ShouldPostItToThePage', async () => {
    const sink = createPageSink();
    joinLive();
    await renderScreen(screenFor(sink));
    await screen.findByTestId(guestScreenTestIds.pageHost);

    const state = {
      type: 'listenState',
      status: 'listening',
      readingSeq: 4,
      nextSeq: null,
      skipped: 0,
      skippedAt: null,
    } as const;
    sink.post(state);
    expect(pageCalls().map((call: { payload: string }) => call.payload)).toEqual([
      JSON.stringify(state),
    ]);
  });

  it('GuestScreen_WhenJoined_ShouldKeepTheScreenAwake', async () => {
    const keepAwake = jest.mocked(useKeepAwake);
    keepAwake.mockClear();
    fakeHub();
    fakeApi({ [joinRoute]: { status: 404, body: { error: 'no_session' } } });
    const refused = await renderScreen(screenFor());
    await screen.findByTestId(joinTestIds.noSession);
    expect(keepAwake).not.toHaveBeenCalled();
    await refused.unmount();

    joinLive();
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);
    expect(keepAwake).toHaveBeenCalledWith('guest-talk');
  });

  it('GuestScreen_WhenLobby_ShouldShowLobby', async () => {
    const hub = fakeHub();
    const lobby = anAudienceState({ phase: 'lobby' });
    hub.respond('JoinAudience', lobby);
    fakeApi({ [joinRoute]: aJoinSummary({ state: lobby }) });
    await renderScreen(screenFor());

    expect(await screen.findByTestId(joinTestIds.lobby)).toBeOnTheScreen();
    expect(screen.queryByTestId(guestScreenTestIds.pageHost)).toBeNull();
  });

  it('GuestScreen_WhenEnded_ShouldShowEnded', async () => {
    const hub = fakeHub();
    const ended = anAudienceState({ phase: 'ended', current: null });
    hub.respond('JoinAudience', ended);
    fakeApi({ [joinRoute]: aJoinSummary({ state: ended }) });
    await renderScreen(screenFor());

    expect(await screen.findByTestId(joinTestIds.ended)).toBeOnTheScreen();
    expect(screen.queryByTestId(guestScreenTestIds.pageHost)).toBeNull();
  });

  it('GuestScreen_WhenRefused_ShouldShowRefusal', async () => {
    fakeHub();
    fakeApi({ [joinRoute]: { status: 404, body: { error: 'no_session' } } });
    await renderScreen(screenFor());

    expect(await screen.findByTestId(joinTestIds.noSession)).toBeOnTheScreen();
  });

  it('GuestScreen_WhenOffline_ShouldShowOfflineWithRetry', async () => {
    const hub = joinLive();
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);
    // The page has not loaded yet when the connection drops.
    await act(async () => hub.drop());
    expect(screen.getByTestId(joinTestIds.offline)).toBeOnTheScreen();

    // Retry joins again on a new connection.
    await fireEvent.press(screen.getByTestId(guestScreenTestIds.retry));
    expect(hub.builds).toBe(2);
  });

  it('GuestScreen_WhenWebViewLoadFails_ShouldShowOfflineWithRetry', async () => {
    joinLive();
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);

    await act(async () => webViewProps().onError());
    expect(screen.queryByTestId(guestScreenTestIds.pageHost)).toBeNull();
    expect(screen.getByTestId(joinTestIds.offline)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId(guestScreenTestIds.retry));
    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(screen.queryByTestId(guestScreenTestIds.retry)).toBeNull();
  });

  it('GuestScreen_WhenLinkOffOrigin_ShouldOpenSystemBrowser', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    joinLive();
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);

    expect(webview.requestNavigation(`${pageUrl}?x=1`, guestScreenTestIds.pageHost)).toBe(true);
    expect(open).not.toHaveBeenCalled();
    expect(
      webview.requestNavigation('https://elsewhere.example/a', guestScreenTestIds.pageHost),
    ).toBe(false);
    expect(open).toHaveBeenCalledWith('https://elsewhere.example/a');
    open.mockRestore();
  });

  describe('files outside the live talk', () => {
    const states = {
      lobby: anAudienceState({ phase: 'lobby', seq: 3, current: null }),
      ended: anAudienceState({ phase: 'ended', seq: 3, current: null }),
    };
    const own = { lobby: joinTestIds.lobby, ended: joinTestIds.ended };
    const joinWithFiles = (state: typeof live) => {
      const hub = fakeHub();
      hub.respond('JoinAudience', state);
      fakeApi({ [joinRoute]: aJoinSummary({ state, hasFiles: true }) });
      return hub;
    };
    const goLive = (hub: ReturnType<typeof fakeHub>) =>
      act(async () => hub.emit('audienceEvent', { ...live, type: 'audienceState', seq: 4 }));

    it.each(['ended', 'lobby'] as const)(
      'GuestScreen_WhenFilesAndPhaseIs_%s_ShouldShowTheWebPage',
      async (phase) => {
        joinWithFiles(states[phase]);
        await renderScreen(screenFor());

        expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
        expect(webViewProps().source).toMatchObject({ uri: pageUrl });
        // The app's own state stays in view until the page has loaded.
        expect(screen.getByTestId(own[phase])).toBeOnTheScreen();
        await act(async () => webViewProps().onLoadEnd());
        expect(screen.queryByTestId(own[phase])).toBeNull();
        expect(webViewProps().pointerEvents).toBe('auto');
      },
    );

    it('GuestScreen_WhenLobbyWithFilesGoesLive_ShouldKeepTheSamePage', async () => {
      const hub = joinWithFiles(states.lobby);
      await renderScreen(screenFor());
      await screen.findByTestId(guestScreenTestIds.pageHost);
      await act(async () => webViewProps().onLoadEnd());

      await goLive(hub);

      // Mount index 0: the first WebView is still the one on screen (a second load would have unmounted it).
      expect(webViewProps()).toBe(webview.propsOf(0));
      expect(webViewProps().pointerEvents).toBe('auto');
      expect(screen.queryByTestId(joinTestIds.title)).toBeNull();
    });

    it.each([
      ['loaded', true],
      ['still loading', false],
    ])('GuestScreen_WhenLiveWithFilesEndsAndPageIs_%s_ShouldKeepTheSamePage', async (_, loaded) => {
      const hub = joinWithFiles(live);
      await renderScreen(screenFor());
      await screen.findByTestId(guestScreenTestIds.pageHost);
      if (loaded) await act(async () => webViewProps().onLoadEnd());

      await act(async () =>
        hub.emit('audienceEvent', { ...states.ended, type: 'audienceState', seq: 4 }),
      );

      // Mount index 0: the first WebView is still the one on screen.
      expect(webViewProps()).toBe(webview.propsOf(0));
      if (!loaded) expect(screen.getByTestId(joinTestIds.ended)).toBeOnTheScreen();
      await act(async () => webViewProps().onLoadEnd());
      expect(screen.queryByTestId(joinTestIds.title)).toBeNull();
    });

    it('GuestScreen_WhenPageFailedAndTheConnectionDropped_ShouldOfferOneTryAgain', async () => {
      const hub = joinWithFiles(states.lobby);
      await renderScreen(screenFor());
      await screen.findByTestId(guestScreenTestIds.pageHost);
      await act(async () => webViewProps().onError());

      await act(async () => hub.drop());

      expect(screen.getByTestId(guestScreenTestIds.filesFailed)).toBeOnTheScreen();
      expect(screen.getAllByTestId(guestScreenTestIds.retry)).toHaveLength(1);
    });

    it.each(['ended', 'lobby'] as const)(
      'GuestScreen_WhenPageFailsAndPhaseIs_%s_ShouldShowThatPhase',
      async (phase) => {
        joinWithFiles(states[phase]);
        await renderScreen(screenFor());
        await screen.findByTestId(guestScreenTestIds.pageHost);

        await act(async () => webViewProps().onError());

        expect(screen.queryByTestId(guestScreenTestIds.pageHost)).toBeNull();
        expect(screen.getByTestId(own[phase])).toBeOnTheScreen();
        expect(screen.queryByTestId(joinTestIds.offline)).toBeNull();
        expect(screen.getByTestId(guestScreenTestIds.filesFailed)).toHaveTextContent(
          "Couldn't load the files.",
        );

        await fireEvent.press(screen.getByTestId(guestScreenTestIds.retry));

        expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
        expect(screen.getByTestId(own[phase])).toBeOnTheScreen();
        expect(screen.queryByTestId(guestScreenTestIds.filesFailed)).toBeNull();
        await act(async () => webViewProps().onLoadEnd());
        expect(screen.queryByTestId(own[phase])).toBeNull();
      },
    );

    it('GuestScreen_WhenPageFailedInTheLobbyAndTheTalkGoesLive_ShouldLoadItAgain', async () => {
      const hub = joinWithFiles(states.lobby);
      await renderScreen(screenFor());
      await screen.findByTestId(guestScreenTestIds.pageHost);
      await act(async () => webViewProps().onError());

      await goLive(hub);

      expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
      expect(screen.queryByTestId(joinTestIds.offline)).toBeNull();
    });
  });

  describe('navigation', () => {
    let open: jest.SpiedFunction<typeof Linking.openURL>;
    beforeEach(() => {
      open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    });
    afterEach(() => open.mockRestore());

    const onPage = async () => {
      joinLive();
      await renderScreen(screenFor());
      await screen.findByTestId(guestScreenTestIds.pageHost);
    };
    const goTo = (url: string) => webview.requestNavigation(url, guestScreenTestIds.pageHost);

    it.each(['', '/en', '/th', '/zh-hant', '/yue'])(
      'GuestPageView_WhenDownloadAddressUnder_%s_ShouldOpenSystemBrowserAndStay',
      async (segment) => {
        await onPage();
        const url = `${HOSTED_SERVER}${segment}/api/join/downloads/a-token_1`;

        expect(goTo(url)).toBe(false);
        expect(open.mock.calls).toEqual([[url]]);
      },
    );

    it.each([
      `/${code}`,
      `/en/${code}`,
      `/zh-hant/${code}`,
      `/${code}?next=/api/join/downloads/a`,
      `/${code}#/api/join/downloads/a`,
      `/api/join/${code}/files/df_1/content`,
      '/api/join/downloads',
      '/api/join/downloadsx/a',
    ])('GuestPageView_WhenOwnAddressIs_%s_ShouldLoadItInThePage', async (path) => {
      await onPage();

      expect(goTo(`${HOSTED_SERVER}${path}`)).toBe(true);
      expect(open).not.toHaveBeenCalled();
    });

    // Another origin's address is an outside link, whatever its path says.
    it.each([
      `${HOSTED_SERVER}.elsewhere.example/api/join/downloads/a`,
      `https://elsewhere.example/en/api/join/downloads/a`,
      `https://elsewhere.example/?to=${HOSTED_SERVER}/api/join/downloads/a`,
    ])('GuestPageView_WhenLookAlikeIs_%s_ShouldTreatItAsAnOutsideLink', async (url) => {
      await onPage();

      expect(goTo(url)).toBe(false);
      expect(open.mock.calls).toEqual([[url]]);
    });

    it.each([`${HOSTED_SERVER}/api/join/downloads/a-token_1`, 'https://elsewhere.example/a'])(
      'GuestPageView_WhenBrowserCannotOpen_%s_ShouldStayAndLogNothing',
      async (url) => {
        await onPage();
        const logs = (['log', 'info', 'warn', 'error'] as const).map((level) =>
          jest.spyOn(console, level).mockImplementation(() => undefined),
        );
        open.mockRejectedValue(new Error(`Could not open URL '${url}'`));

        expect(goTo(url)).toBe(false);
        await act(async () => undefined);

        expect(open).toHaveBeenCalledTimes(1);
        for (const log of logs) expect(log).not.toHaveBeenCalled();
        expect(screen.getByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
        expect(goTo(pageUrl)).toBe(true);
        logs.forEach((log) => log.mockRestore());
      },
    );
  });

  describe('immersion', () => {
    const reactNative = jest.requireActual<typeof import('react-native')>('react-native');
    // The window, and the whole screen it is on (the same size here: the bars are not counted).
    const dimensions = (width: number, height: number) => {
      jest
        .spyOn(reactNative.Dimensions, 'get')
        .mockReturnValue({ width, height, scale: 1, fontScale: 1 });
      return jest
        .spyOn(reactNative, 'useWindowDimensions')
        .mockReturnValue({ width, height, scale: 1, fontScale: 1 });
    };
    afterEach(() => jest.restoreAllMocks());

    it('GuestScreen_WhenSideways_ShouldHideBarsAndUnlockRotation', async () => {
      const setOptions = jest.fn();
      const spy = dimensions(844, 390);
      const { result, rerender } = await renderHook(() => useGuestImmersion({ setOptions }));
      expect(result.current).toBe(true);
      expect(setOptions).toHaveBeenLastCalledWith({
        orientation: 'default',
        statusBarHidden: true,
        navigationBarHidden: true,
        autoHideHomeIndicator: true,
      });

      // Upright, the bars are back; rotation stays unlocked so the guest can turn the phone.
      spy.mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
      await rerender({});
      expect(setOptions).toHaveBeenLastCalledWith({
        orientation: 'default',
        statusBarHidden: false,
        navigationBarHidden: false,
        autoHideHomeIndicator: false,
      });
      spy.mockRestore();
    });

    // Book-style foldables, in dp or pt (the client's GuestFold.spec.tsx has where the sizes come from): each cover and
    // inner screen, upright and sideways. Only a cover screen held sideways is short enough for the full-screen slide.
    it.each([
      ['Galaxy Z Fold8 cover upright', 475, 751, false],
      ['Galaxy Z Fold8 cover sideways', 751, 475, true],
      ['Galaxy Z Fold8 inner upright', 770, 1020, false],
      ['Galaxy Z Fold8 inner sideways', 1020, 770, false],
      ['iPhone Duo cover upright', 466, 678, false],
      ['iPhone Duo cover sideways', 678, 466, true],
      ['iPhone Duo inner upright', 626, 890, false],
      ['iPhone Duo inner sideways', 890, 626, false],
    ])(
      'GuestScreen_WhenOn_%s_ShouldGoImmersiveOnlyWhenThePageFillsTheScreenWithTheSlide',
      async (_name, width, height, immersive) => {
        const setOptions = jest.fn();
        dimensions(width, height);
        const { result } = await renderHook(() => useGuestImmersion({ setOptions }));
        expect(result.current).toBe(immersive);
        expect(setOptions).toHaveBeenLastCalledWith({
          orientation: 'default',
          statusBarHidden: immersive,
          navigationBarHidden: immersive,
          autoHideHomeIndicator: immersive,
        });
      },
    );
  });
});
