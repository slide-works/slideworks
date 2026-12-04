import { act } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import appJson from '../app.json';
import { links } from './links';
import { accountTestIds } from './screens/account/testIds';
import { joinCardTestIds } from './screens/home/joinTestIds';
import { homeTestIds } from './screens/home/testIds';
import { presentingTestIds } from './screens/home/presentingTestIds';
import { guestScreenTestIds } from './screens/guest/testIds';
import { guestKey } from './guest/guestStore';
import { SESSION_KEY } from './session/sessionStore';
import { fakeApi } from './test-support/fakeApi';
import { aJoinSummary, anAudienceState, aPresentationJoined } from './test-support/builders';
import { fakeHub } from './test-support/fakeHub';
import { mockStorage } from './test-support/nativeMocks';
import { fakeModelStore } from './test-support/liveSpeech/fakes';
import { renderApp } from './test-support/renderApp';
import { signedInApi } from './test-support/signedInApi';

const origin = 'https://slideworks.app';
const signedIn = { origin, email: 'sam@example.com', secret: 'swd_secret' };
const guestId = '0123456789abcdef0123456789abcdef';

describe('app', () => {
  it('signed out lands on Home', async () => {
    await renderApp({ api: fakeApi() });

    expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen();
  });

  it('signed out cannot open Talks', async () => {
    await renderApp({ url: links.talks(), api: fakeApi() });

    expect(screen.queryByTestId(presentingTestIds.section)).toBeNull();
    expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen();
  });

  const refreshes = (store: ReturnType<typeof fakeModelStore>) =>
    store.calls.filter((call) => call.method === 'refresh').length;

  it('signed in refreshes the speech models once, even after opening Account and coming back', async () => {
    const modelStore = fakeModelStore();
    await renderApp({
      url: links.home(),
      api: signedInApi(),
      signedIn,
      liveSpeech: { modelStore },
    });
    expect(refreshes(modelStore)).toBe(1);

    await fireEvent.press(screen.getByTestId(homeTestIds.account));
    expect(await screen.findByTestId(accountTestIds.root)).toBeOnTheScreen();
    await act(async () => router.back());

    expect(await screen.findByTestId(homeTestIds.root)).toBeOnTheScreen();
    expect(refreshes(modelStore)).toBe(1);
  });

  it('signed in, starting at the old Talks link refreshes the speech models once', async () => {
    const modelStore = fakeModelStore();
    await renderApp({
      url: links.talks(),
      api: signedInApi(),
      signedIn,
      liveSpeech: { modelStore },
    });

    expect(await screen.findByTestId(homeTestIds.root)).toBeOnTheScreen();
    expect(refreshes(modelStore)).toBe(1);
  });

  it('signed in, a cold start into a talk refreshes the speech models once', async () => {
    fakeHub().respond('JoinPresentation', aPresentationJoined());
    const modelStore = fakeModelStore();
    await renderApp({
      url: links.talk('d1'),
      api: signedInApi(),
      signedIn,
      liveSpeech: { modelStore },
    });

    expect(refreshes(modelStore)).toBe(1);
  });

  it('signed in, the old Talks link lands on Home with Presenting now', async () => {
    await renderApp({ url: links.talks(), api: signedInApi(), signedIn });

    expect(await screen.findByTestId(presentingTestIds.section)).toBeOnTheScreen();
    expect(screen.queryByTestId(joinCardTestIds.card)).toBeNull();
    expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen();
    expect(screen).toHavePathname(String(links.home()));
  });

  it('a 401 session_ended on a signed-in request returns Home signed out and keeps the guest id', async () => {
    const server = signedInApi({
      'GET /api/presentations': { status: 401, body: { error: 'session_ended' } },
    });
    await renderApp({
      url: links.home(),
      api: server,
      signedIn,
      guest: { origin, id: guestId },
    });
    // Home's own GET /api/presentations is the signed-in request that gets the 401.
    await waitFor(() => expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen());
    expect(screen.queryByTestId(presentingTestIds.section)).toBeNull();
    expect(mockStorage.secure.get(SESSION_KEY) ?? '').toBe('');
    expect(JSON.parse(mockStorage.kv.get(guestKey(origin)) ?? '{}').id).toBe(guestId);
    expect(server.callsTo('GET /api/presentations')[0].headers.Authorization).toBe(
      'Bearer swd_secret',
    );
  });

  it('signed in, the name on Home opens Account, and Sign out returns Home signed out keeping the guest id', async () => {
    const server = signedInApi({ 'DELETE /api/auth/device-sessions/current': { status: 204 } });
    await renderApp({ url: links.home(), api: server, signedIn, guest: { origin, id: guestId } });

    await fireEvent.press(screen.getByTestId(homeTestIds.account));
    expect(screen.getByTestId(accountTestIds.root)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(accountTestIds.signOut));
    await fireEvent.press(screen.getByTestId(accountTestIds.confirmSignOut));

    await waitFor(() => expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen());
    expect(server.callsTo('DELETE /api/auth/device-sessions/current')).toHaveLength(1);
    expect(mockStorage.secure.get(SESSION_KEY) ?? '').toBe('');
    expect(JSON.parse(mockStorage.kv.get(guestKey(origin)) ?? '{}').id).toBe(guestId);
  });
});
type PageHooks = {
  propsOf(target: string): Record<string, unknown>;
  callsFor(target: string): { method: string; payload: string }[];
  emitMessage(data: string, target: string, url?: string): void;
  requestNavigation(url: string, target: string): boolean;
};
const webview = (jest.requireMock('react-native-webview') as { __test: PageHooks }).__test;

describe('guest screen', () => {
  const code = '123456';
  const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });
  const openJoinLink = async () => {
    fakeHub().respond('JoinAudience', live);
    await renderApp({
      url: links.join(code),
      api: fakeApi({
        [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }),
      }),
    });
  };
  // The orientation each mounted native screen asks for, from the rendered tree.
  const orientations = () => {
    const found: unknown[] = [];
    const walk = (node: unknown) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node !== 'object' || node === null) return;
      const { props, children } = node as { props?: Record<string, unknown>; children?: unknown };
      if (props && 'screenOrientation' in props) found.push(props.screenOrientation);
      walk(children);
    };
    walk(screen.toJSON());
    return found;
  };

  it('app_WhenJoinLinkOpened_ShouldLandOnGuestScreen', async () => {
    await openJoinLink();

    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(screen).toHavePathname(`/join/${code}`);
    // The route's sink is the WebView's: the page's hub message is answered into it (C13).
    await act(async () =>
      webview.emitMessage(
        JSON.stringify({ type: 'hub.start', gen: 1, id: 1 }),
        guestScreenTestIds.pageHost,
      ),
    );
    expect(
      webview
        .callsFor(guestScreenTestIds.pageHost)
        .map((call: { payload: string }) => JSON.parse(call.payload)),
    ).toEqual([{ type: 'hub.started', gen: 1, id: 1 }]);
  });

  it('HomeScreen_WhenOpenedAfterGuestScreen_ShouldStayPortrait', async () => {
    await openJoinLink();
    await screen.findByTestId(guestScreenTestIds.pageHost);
    // Only the guest screen unlocks rotation (D26).
    expect(orientations()).toEqual(['default']);
    await act(async () => router.dismissTo(links.home()));

    expect(await screen.findByTestId(homeTestIds.root)).toBeOnTheScreen();
    expect(orientations()).toEqual(['portrait_up']);
  });

  it('RootLayout_WhenUnfolded_ShouldLetEveryScreenRotate', async () => {
    await renderApp({ url: links.home(), api: fakeApi(), device: 'foldUpright' });

    expect(await screen.findByTestId(homeTestIds.root)).toBeOnTheScreen();
    expect(orientations()).toEqual(['default']);
  });
});

describe('appJson', () => {
  it('appJson_WhenRead_ShouldUseOneMicrophoneTextForBothUses', () => {
    const { expo } = appJson;
    const audio = expo.plugins.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-audio',
    );
    const pluginText = Array.isArray(audio) ? (audio[1] as { microphonePermission: string }) : null;

    expect(expo.ios.infoPlist.NSMicrophoneUsageDescription).toContain('when you present');
    expect(expo.ios.infoPlist.NSMicrophoneUsageDescription).toContain('When you listen to a talk');
    expect(pluginText?.microphonePermission).toBe(expo.ios.infoPlist.NSMicrophoneUsageDescription);
  });
});
