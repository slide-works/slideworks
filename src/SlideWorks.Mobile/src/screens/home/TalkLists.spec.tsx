import { dehydrate, QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { cleanup } from '@testing-library/react-native/pure';
import { QUERY_CACHE_KEY } from '../../queries/queryClient';
import { links } from '../../links';
import { aDeckRow, aDecksLibrary, aPresentationJoined } from '../../test-support/builders';
import { fakeHub } from '../../test-support/fakeHub';
import type { FakeApi, FakeApiTable } from '../../test-support/fakeApi';
import { mockStorage } from '../../test-support/nativeMocks';
import { renderScreen } from '../../test-support/renderScreen';
import { renderApp } from '../../test-support/renderApp';
import { signedInApi as baseApi } from '../../test-support/signedInApi';
import { TalkLists } from './TalkLists';
import { decksTestIds } from './decksTestIds';
import { talksQueryKey } from './talksQuery';

import { SESSION_KEY } from '../../session/sessionStore';
const origin = 'https://slides.example.org';
const signedIn = { origin, email: 'sam@example.com', secret: 'swd_secret' };

function signIn() {
  mockStorage.secure.set(SESSION_KEY, JSON.stringify({ origin, secret: signedIn.secret }));
}

// Home also reads GET /api/presentations: nothing is live unless a test says so.
function signedInApi(overrides: FakeApiTable = {}) {
  return baseApi({ 'GET /api/presentations': { presentations: [] }, ...overrides });
}

const mine = aDeckRow({ id: 'mine1', title: 'Ship smaller', updatedLabel: '2 min ago' });
const shared = aDeckRow({ id: 'shared1', title: 'Q4 review', updatedLabel: 'yesterday' });

// renderApp switches Jest to fake timers, which the query client and the persister schedule on: advance them.
async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });
}

describe('TalkLists on Home', () => {
  // Unmount first, on the fake timers renderApp switched on: React's teardown work is queued on them, so switching back
  // to real timers before the library's own cleanup left that unmount waiting forever on Node 22 (CI's Node).
  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  it('TalkLists_WhenSignedIn_ShouldListDecksAndSharedDecksUnderTheirHeadings', async () => {
    const api = signedInApi({
      'GET /api/decks': aDecksLibrary({ decks: [mine], sharedWithMe: [shared] }),
    });
    signIn();
    await renderScreen(<TalkLists />);

    await screen.findByTestId(decksTestIds.row('mine1'));
    const owned = within(screen.getByTestId(decksTestIds.section('mine')));
    const sharedRows = within(screen.getByTestId(decksTestIds.section('shared')));
    expect(owned.getByTestId(decksTestIds.row('mine1'))).toHaveTextContent(new RegExp(mine.title));
    expect(owned.getByTestId(decksTestIds.row('mine1'))).toHaveTextContent(
      new RegExp(`Updated ${mine.updatedLabel}`),
    );
    expect(owned.queryByTestId(decksTestIds.row('shared1'))).toBeNull();
    expect(sharedRows.getByTestId(decksTestIds.row('shared1'))).toHaveTextContent(
      new RegExp(shared.title),
    );
    expect(sharedRows.getByTestId(decksTestIds.row('shared1'))).toHaveTextContent(
      new RegExp(shared.updatedLabel),
    );
    expect(sharedRows.queryByTestId(decksTestIds.row('mine1'))).toBeNull();
    expect(owned.getByRole('header')).toBeOnTheScreen();
    const [call] = api.callsTo('GET /api/decks');
    expect(call.origin).toBe(origin);
    expect(call.headers.Authorization).toBe('Bearer swd_secret');
  });

  it('TalkLists_WhenThereAreNoDecks_ShouldShowTheEmptyMessage', async () => {
    signedInApi({
      'GET /api/decks': aDecksLibrary({ decks: [], sharedWithMe: [] }),
    });
    signIn();
    await renderScreen(<TalkLists />);

    expect(await screen.findByTestId(decksTestIds.empty)).toBeOnTheScreen();
    expect(screen.queryByTestId(decksTestIds.section('mine'))).toBeNull();
  });

  it('TalkLists_WhenTheLoadFails_ShouldShowRetryThatLoadsTheList', async () => {
    const api = signedInApi({ 'GET /api/decks': { status: 500, body: { error: 'Boom' } } });
    signIn();
    await renderScreen(<TalkLists />);

    expect(await screen.findByTestId(decksTestIds.failed)).toBeOnTheScreen();
    api.set({ 'GET /api/decks': aDecksLibrary({ decks: [mine], sharedWithMe: [] }) });
    await fireEvent.press(screen.getByTestId(decksTestIds.retry));

    expect(await screen.findByTestId(decksTestIds.row('mine1'))).toBeOnTheScreen();
    expect(screen.queryByTestId(decksTestIds.failed)).toBeNull();
  });

  it('TalkLists_WhenARowIsPressed_ShouldOpenTheTalk', async () => {
    fakeHub().respond('JoinPresentation', aPresentationJoined());
    const api = signedInApi({
      'GET /api/decks': aDecksLibrary({ decks: [mine], sharedWithMe: [] }),
    });
    await renderApp({ url: links.home(), api, signedIn });

    await settle();
    await fireEvent.press(screen.getByTestId(decksTestIds.row('mine1')));
    await settle();

    expect(screen).toHavePathname(String(links.talk('mine1')));
  });

  it('TalkLists_WhenTheNetworkIsSlow_ShouldShowThePersistedListFirst', async () => {
    const cached = new QueryClient();
    cached.setQueryData(talksQueryKey, aDecksLibrary({ decks: [mine], sharedWithMe: [] }), {
      updatedAt: Date.now() - 60_000,
    });
    mockStorage.kv.set(
      QUERY_CACHE_KEY,
      JSON.stringify({ buster: '', timestamp: Date.now(), clientState: dehydrate(cached) }),
    );
    const api = holdDecks(signedInApi());

    await renderApp({ url: links.home(), api, signedIn });
    await settle();

    expect(screen.getByTestId(decksTestIds.row('mine1'))).toBeOnTheScreen();
    expect(api.held()).toBe(1);
  });
});

// A table whose GET /api/decks never answers, so the screen can only show what the persisted cache holds. held() is a
// function, not a getter: Babel's object spread helper would copy a getter's value once, when the object is built.
function holdDecks(api: FakeApi): FakeApi & { held(): number } {
  let held = 0;
  return {
    ...api,
    held: () => held,
    install() {
      api.install();
      const answer = globalThis.fetch;
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        if (new URL(String(input)).pathname !== '/api/decks') return answer(input, init);
        held += 1;
        return new Promise(() => undefined);
      }) as typeof fetch;
    },
  };
}
