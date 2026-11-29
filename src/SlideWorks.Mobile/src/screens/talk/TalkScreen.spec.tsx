import { act, screen } from '@testing-library/react-native';
import { platform } from '@slideworks/core/platform';
import type { PresentationStateSummary } from '@slideworks/core/realtime/shapes';
import { guestKey } from '../../guest/guestStore';
import { SESSION_KEY } from '../../session/sessionStore';
import { aPresentationJoined } from '../../test-support/builders';
import { fakeHub } from '../../test-support/fakeHub';
import { DEVICE_NAME, mockStorage } from '../../test-support/nativeMocks';
import { renderScreen } from '../../test-support/renderScreen';
import { signedInApi } from '../../test-support/signedInApi';
import { RETRY_DELAYS_MS } from './presentationConnection';
import { talkTestIds } from './testIds';
import { TalkScreen } from './TalkScreen';

const origin = 'https://slides.example.org';
const deckId = '7Kq2abcdEFGH';
const presenterPath = `GET /api/decks/${deckId}/presenter`;

function signIn() {
  mockStorage.secure.set(SESSION_KEY, JSON.stringify({ origin, secret: 'swd_secret' }));
}

// The next state after the join answer: same epoch, a higher seq.
function stateAfterJoin(state: Partial<PresentationStateSummary>): PresentationStateSummary {
  const joined = aPresentationJoined().state;
  return { ...joined, seq: joined.seq + 1, ...state };
}

async function renderTalk() {
  signIn();
  const api = signedInApi({ [presenterPath]: { title: 'Ship smaller' } });
  const hub = fakeHub();
  hub.respond('JoinPresentation', aPresentationJoined({ slide: 3 }));
  const rendered = await renderScreen(<TalkScreen deckId={deckId} />);
  return { api, hub, ...rendered };
}

describe('Talk', () => {
  it('shows the title and the current slide', async () => {
    const { hub } = await renderTalk();

    expect(await screen.findByTestId(talkTestIds.title)).toHaveTextContent('Ship smaller');
    expect(await screen.findByTestId(talkTestIds.slide)).toHaveTextContent(/\b3\b/);
    const [join] = hub.invokes;
    expect(join.method).toBe('JoinPresentation');
    const [joinedDeck, clientId, role, label, timeZone, resume] = join.args;
    expect({ joinedDeck, role, label, resume }).toEqual({
      joinedDeck: deckId,
      role: 'phone',
      label: DEVICE_NAME,
      resume: null,
    });
    expect(clientId).toEqual(expect.stringMatching(/\S{16,}/));
    expect(timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('slide number follows presentation events', async () => {
    const { hub } = await renderTalk();
    await screen.findByTestId(talkTestIds.slide);

    await act(async () => hub.emit('presentationState', stateAfterJoin({ slide: 7 })));

    expect(screen.getByTestId(talkTestIds.slide)).toHaveTextContent(/\b7\b/);
  });

  it('drops a join answer older than an event that came first', async () => {
    signIn();
    signedInApi({ [presenterPath]: { title: 'Ship smaller' } });
    const hub = fakeHub();
    let answer: (joined: unknown) => void = () => undefined;
    hub.respond('JoinPresentation', () => new Promise((resolve) => (answer = resolve)));
    await renderScreen(<TalkScreen deckId={deckId} />);
    await screen.findByTestId(talkTestIds.title);

    await act(async () => hub.emit('presentationState', stateAfterJoin({ slide: 5 })));
    await act(async () => answer(aPresentationJoined({ slide: 3 })));

    expect(screen.getByTestId(talkTestIds.slide)).toHaveTextContent(/\b5\b/);
  });

  it('drops an event for another deck', async () => {
    const { hub } = await renderTalk();
    await screen.findByTestId(talkTestIds.slide);

    await act(async () =>
      hub.emit('presentationState', stateAfterJoin({ slide: 7, deckId: 'otherDeck1' })),
    );

    expect(screen.getByTestId(talkTestIds.slide)).toHaveTextContent(/\b3\b/);
  });

  it('accepts a new epoch even when its seq is lower', async () => {
    const { hub } = await renderTalk();
    await screen.findByTestId(talkTestIds.slide);
    const joined = aPresentationJoined().state;

    await act(async () =>
      hub.emit('presentationState', {
        ...joined,
        epoch: `${joined.epoch}-restarted`,
        seq: Math.max(0, joined.seq - 1),
        slide: 8,
      }),
    );

    expect(screen.getByTestId(talkTestIds.slide)).toHaveTextContent(/\b8\b/);
  });

  it('retries a failed join with back-off while the connection stays up', async () => {
    signIn();
    signedInApi({ [presenterPath]: { title: 'Ship smaller' } });
    const hub = fakeHub();
    let attempts = 0;
    hub.respond('JoinPresentation', () => {
      attempts += 1;
      if (attempts <= 2) throw new Error('server failed');
      return aPresentationJoined({ slide: 4 });
    });
    jest.useFakeTimers();
    try {
      await renderScreen(<TalkScreen deckId={deckId} />);
      // Attempts 1 and 2 fail: the second waits the second back-off delay.
      await act(async () => jest.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] + 1));
      expect(attempts).toBe(2);
      await act(async () => jest.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1] - 100));
      expect(attempts).toBe(2);
      expect(screen.queryByTestId(talkTestIds.slide)).toBeNull();

      await act(async () => jest.advanceTimersByTimeAsync(200));
      expect(attempts).toBe(3);
      expect(screen.getByTestId(talkTestIds.slide)).toHaveTextContent(/\b4\b/);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not join again after a refusal, even when the close arrives later', async () => {
    signIn();
    signedInApi({ [presenterPath]: { title: 'Ship smaller' } });
    const hub = fakeHub();
    hub.respond('JoinPresentation', () => {
      throw new Error(
        "An unexpected error occurred invoking 'JoinPresentation' on the server. HubException: Deck not found",
      );
    });
    jest.useFakeTimers();
    try {
      await renderScreen(<TalkScreen deckId={deckId} />);
      await act(async () => jest.advanceTimersByTimeAsync(1));
      expect(screen.getByTestId(talkTestIds.notYours)).toBeOnTheScreen();

      await act(async () =>
        jest.advanceTimersByTimeAsync(RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1] * 2),
      );

      expect(hub.invokes.filter((call) => call.method === 'JoinPresentation')).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops retrying a failed join once the screen is gone', async () => {
    signIn();
    signedInApi({ [presenterPath]: { title: 'Ship smaller' } });
    const hub = fakeHub();
    hub.respond('JoinPresentation', () => {
      throw new Error('server failed');
    });
    jest.useFakeTimers();
    try {
      const { unmount } = await renderScreen(<TalkScreen deckId={deckId} />);
      await act(async () => jest.advanceTimersByTimeAsync(1));
      await unmount();
      const joins = hub.invokes.length;

      await act(async () => jest.advanceTimersByTimeAsync(60_000));

      expect(hub.invokes).toHaveLength(joins);
    } finally {
      jest.useRealTimers();
    }
  });

  it('the hub gets the bearer for the signed-in origin only', async () => {
    mockStorage.kv.set(
      guestKey(origin),
      JSON.stringify({ id: '0123456789abcdef0123456789abcdef', lastUsedAt: Date.now() }),
    );
    const { hub, runtime } = await renderTalk();
    await screen.findByTestId(talkTestIds.slide);

    expect(hub.auth?.kind).toBe('bearer');
    const auth = hub.auth as Extract<typeof hub.auth, { kind: 'bearer' }>;
    expect(platform().apiOrigin()).toBe(origin);
    expect(auth.secret()).toBe('swd_secret');

    expect(hub.auth).not.toHaveProperty('guestId');
    // Read at each (re)connect, so a signed-out app sends nothing.
    runtime.session.clearSecret();
    expect(auth.secret()).toBeNull();
  });

  it('shows reconnecting while the hub is down', async () => {
    const { hub } = await renderTalk();
    await screen.findByTestId(talkTestIds.slide);
    expect(screen.queryByTestId(talkTestIds.reconnecting)).toBeNull();

    await act(async () => hub.drop());
    expect(screen.getByTestId(talkTestIds.reconnecting)).toBeOnTheScreen();

    hub.respond('JoinPresentation', { state: stateAfterJoin({ slide: 9 }) });
    await act(async () => hub.restore());

    expect(screen.queryByTestId(talkTestIds.reconnecting)).toBeNull();
    expect(screen.getByTestId(talkTestIds.slide)).toHaveTextContent(/\b9\b/);
    expect(hub.invokes.filter((call) => call.method === 'JoinPresentation')).toHaveLength(2);
  });

  describe('not yours message', () => {
    it('when the deck answers 404', async () => {
      signIn();
      signedInApi({ [presenterPath]: { status: 404, body: { error: 'Not found' } } });
      fakeHub().respond('JoinPresentation', aPresentationJoined());
      await renderScreen(<TalkScreen deckId={deckId} />);

      expect(await screen.findByTestId(talkTestIds.notYours)).toBeOnTheScreen();
      expect(screen.queryByTestId(talkTestIds.slide)).toBeNull();
    });

    it('when the hub refuses the join with DECK_NOT_FOUND', async () => {
      signIn();
      signedInApi({ [presenterPath]: { title: 'Ship smaller' } });
      fakeHub().respond('JoinPresentation', () => {
        throw new Error(
          "An unexpected error occurred invoking 'JoinPresentation' on the server. HubException: Deck not found",
        );
      });
      await renderScreen(<TalkScreen deckId={deckId} />);

      expect(await screen.findByTestId(talkTestIds.notYours)).toBeOnTheScreen();
      expect(screen.queryByTestId(talkTestIds.title)).toBeNull();
    });
  });
});
