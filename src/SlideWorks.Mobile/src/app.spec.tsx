import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { links } from './links';
import { accountTestIds } from './screens/account/testIds';
import { homeTestIds } from './screens/home/testIds';
import { presentingTestIds } from './screens/home/presentingTestIds';
import { guestKey } from './guest/guestStore';
import { SESSION_KEY } from './session/sessionStore';
import { fakeApi } from './test-support/fakeApi';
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

  it('signed in refreshes the speech models once at start', async () => {
    const modelStore = fakeModelStore();
    await renderApp({
      url: links.home(),
      api: signedInApi(),
      signedIn,
      liveSpeech: { modelStore },
    });

    expect(modelStore.calls.filter((call) => call.method === 'refresh')).toHaveLength(1);
  });

  it('signed in, the old Talks link lands on Home with Presenting now', async () => {
    await renderApp({ url: links.talks(), api: signedInApi(), signedIn });

    expect(await screen.findByTestId(presentingTestIds.section)).toBeOnTheScreen();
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
