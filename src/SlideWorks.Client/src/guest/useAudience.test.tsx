import { act, Component, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { captionLine, captionsState } from '../test-support/fixtures/captions';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { guestWheel, spinningWith } from '../test-support/fixtures/wheel';
import type { AudienceState } from './audienceEvents';
import { NO_SESSION, TOO_MANY_ATTEMPTS, type GuestView } from './guestView';
import {
  JITTER_MS,
  REREAD_RETRY_MS,
  SLOW_JITTER_MS,
  THROTTLED_RETRY_MS,
  useAudience,
  type Audience,
} from './useAudience';

// A hub connection the test drives by hand.
const fake = vi.hoisted(() => {
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  const connection = {
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    state: 'Connected' as string,
    invoke: vi.fn(),
    on: vi.fn((name: string, handler: (...args: unknown[]) => void) => (handlers[name] = handler)),
    onreconnecting: vi.fn((handler: () => void) => (handlers.reconnecting = handler)),
    onreconnected: vi.fn((handler: () => void) => (handlers.reconnected = handler)),
    onclose: vi.fn((handler: () => void) => (handlers.close = handler)),
  };
  return { connection, handlers, get: vi.fn() };
});

vi.mock('../realtime/audienceConnection', () => ({
  createAudienceConnection: () => fake.connection,
}));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: { get: fake.get },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const seen = { current: null as unknown as Audience };
const latest = new Proxy({} as Audience, { get: (_t, key) => seen.current[key as keyof Audience] });
const initial = guestView('live');
const random = { current: () => 0 };
const start = { current: null as string | null };

function Probe({ report }: { report: (audience: Audience) => void }) {
  const audience = useAudience('482913', initial, () => random.current(), start.current);
  useEffect(() => report(audience));
  return null;
}
const report = (audience: Audience) => {
  seen.current = audience;
};

const flush = () => act(async () => undefined);
const push = (state: AudienceState) => act(async () => void fake.handlers.audienceEvent(state));
const hubRefusal = (message: string) =>
  new Error(
    `An unexpected error occurred invoking 'JoinAudience' on the server. HubException: ${message}`,
  );

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useRealTimers();
  fake.connection.state = 'Connected';
  random.current = () => 0;
  start.current = null;
  fake.connection.invoke.mockResolvedValue(audienceState({ seq: 50 }));
  fake.get.mockResolvedValue(initial);
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Probe, { report })));
  await flush();
});

afterEach(() => act(() => root.unmount()));

describe('useAudience', () => {
  it('reports live only after JoinAudience answers, landing on the state it returns', async () => {
    expect(fake.connection.invoke).toHaveBeenCalledExactlyOnceWith('JoinAudience', '482913');
    expect(latest.status).toBe('live');
    expect(latest.state.seq).toBe(50);
  });

  it('applies a newer audienceState and ignores one that is not newer', async () => {
    await push(audienceState({ seq: 51, revision: 7 }));
    expect(latest.state.seq).toBe(51);

    await push(audienceState({ seq: 51, revision: 7 }));
    await push(audienceState({ seq: 40, revision: 7 }));
    expect(latest.state.seq).toBe(51);
  });

  it('re-reads the view when the revision changes and passes the new view through', async () => {
    const next = { ...guestView('live'), deckTitle: 'Renamed' };
    fake.get.mockResolvedValue(next);

    await push(audienceState({ seq: 51, revision: 8 }));

    expect(fake.get).toHaveBeenCalledExactlyOnceWith('/api/join/482913');
    expect(latest.view.deckTitle).toBe('Renamed');
  });

  it('does not re-read while the revision stays the same', async () => {
    await push(audienceState({ seq: 51, revision: initial.state.revision }));
    expect(fake.get).not.toHaveBeenCalled();
  });

  it('shows reconnecting, rejoins on reconnect and lands on the current state, never replaying', async () => {
    await act(async () => fake.handlers.reconnecting());
    expect(latest.status).toBe('reconnecting');

    fake.connection.invoke.mockResolvedValue(audienceState({ seq: 90 }));
    await act(async () => fake.handlers.reconnected());

    expect(fake.connection.invoke).toHaveBeenCalledTimes(2);
    expect(latest.status).toBe('live');
    expect(latest.state.seq).toBe(90);
  });

  it('reports offline when the connection closes after the retries run out', async () => {
    await act(async () => fake.handlers.close());
    expect(latest.status).toBe('offline');
  });

  it('reports offline when the connection cannot start', async () => {
    await act(() => root.unmount());
    fake.connection.start.mockRejectedValueOnce(new Error('blocked'));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
    expect(latest.status).toBe('offline');
  });

  it.each(['no_session'])('reports offline when JoinAudience says %s', async (code) => {
    await act(() => root.unmount());
    fake.connection.invoke.mockRejectedValueOnce(hubRefusal(code));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
    expect(latest.status).toBe('offline');
  });

  it('shows the ended phase on audienceEnded', async () => {
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded' }));
    expect(latest.state.phase).toBe('ended');
    expect(latest.state.current).toBeNull();
  });

  it('keeps a state pushed while JoinAudience was in flight when the older answer arrives', async () => {
    await act(() => root.unmount());
    let release!: (state: AudienceState) => void;
    fake.connection.invoke.mockReturnValueOnce(new Promise<AudienceState>((r) => (release = r)));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
    expect(latest.status).toBe('connecting');

    await push(audienceState({ seq: 51 }));
    await act(async () => release(audienceState({ seq: 50 })));

    expect(latest.state.seq).toBe(51);
    expect(latest.status).toBe('live');
  });

  it('keeps a state pushed while JoinAudience was in flight when the answer has the same seq', async () => {
    await act(() => root.unmount());
    let release!: (state: AudienceState) => void;
    fake.connection.invoke.mockReturnValueOnce(new Promise<AudienceState>((r) => (release = r)));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();

    // Go live races the join: the live push arrives first, then the lobby answer with the same seq.
    await push(audienceState({ seq: 51, phase: 'live' }));
    await act(async () => release(audienceState({ seq: 51, phase: 'lobby', current: null })));

    expect(latest.state.phase).toBe('live');
    expect(latest.state.current).not.toBeNull();
    expect(latest.status).toBe('live');
  });

  it('still lands on a lower seq after a reconnect when nothing was pushed meanwhile (server restart)', async () => {
    await push(audienceState({ seq: 51 }));
    await act(async () => fake.handlers.reconnecting());
    fake.connection.invoke.mockResolvedValue(audienceState({ seq: 3 }));
    await act(async () => fake.handlers.reconnected());
    expect(latest.state.seq).toBe(3);
  });

  it('stays reconnecting until the rejoin answers', async () => {
    await act(async () => fake.handlers.reconnecting());
    let release!: (state: AudienceState) => void;
    fake.connection.invoke.mockReturnValueOnce(new Promise<AudienceState>((r) => (release = r)));
    await act(async () => fake.handlers.reconnected());
    expect(latest.status).toBe('reconnecting');

    await act(async () => release(audienceState({ seq: 90 })));
    expect(latest.status).toBe('live');
  });

  it('reports needs_cookies when JoinAudience says no_guest', async () => {
    await act(() => root.unmount());
    fake.connection.invoke.mockRejectedValueOnce(hubRefusal('no_guest'));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
    expect(latest.status).toBe('needs_cookies');
  });

  it('throws any other JoinAudience failure for the error boundary', async () => {
    await act(() => root.unmount());
    fake.connection.invoke.mockRejectedValueOnce(hubRefusal('boom'));
    const errors: unknown[] = [];
    class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch(error: unknown) {
        errors.push(error);
      }
      render() {
        return this.state.failed ? null : this.props.children;
      }
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(createElement(Catch, null, createElement(Probe, { report }))),
    );
    await flush();
    quiet.mockRestore();
    expect(errors).toHaveLength(1);
  });

  it('does not set offline on a network blip during a re-read, and tries the re-read again', async () => {
    vi.useFakeTimers();
    fake.get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fake.get.mockResolvedValueOnce({ ...guestView('live'), deckTitle: 'Renamed' });

    await push(audienceState({ seq: 51, revision: 9 }));
    expect(latest.status).toBe('live');
    expect(latest.view.deckTitle).not.toBe('Renamed');

    await act(async () => vi.advanceTimersByTimeAsync(REREAD_RETRY_MS));
    expect(fake.get).toHaveBeenCalledTimes(2);
    expect(latest.view.deckTitle).toBe('Renamed');
    expect(latest.status).toBe('live');
  });

  it('keeps the screen and tries a throttled re-read again after a slow wait', async () => {
    vi.useFakeTimers();
    random.current = () => 0.5;
    fake.get.mockRejectedValueOnce(new ApiError(TOO_MANY_ATTEMPTS, 429));
    fake.get.mockResolvedValueOnce({ ...guestView('live'), deckTitle: 'Renamed' });

    await push(audienceState({ seq: 51, revision: 9 }));
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(fake.get).toHaveBeenCalledTimes(1);
    expect(latest.status).toBe('live');

    await act(async () => vi.advanceTimersByTimeAsync(THROTTLED_RETRY_MS - 1));
    expect(fake.get).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(SLOW_JITTER_MS + JITTER_MS));
    expect(fake.get).toHaveBeenCalledTimes(2);
    expect(latest.view.deckTitle).toBe('Renamed');
    expect(latest.status).toBe('live');
  });

  it('goes offline and stops re-reading when a re-read says no_session (the deck is gone)', async () => {
    vi.useFakeTimers();
    fake.get.mockRejectedValue(new ApiError(NO_SESSION, 404));
    await push(audienceState({ seq: 51, revision: 9 }));
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(latest.status).toBe('offline');

    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(fake.get).toHaveBeenCalledTimes(1);
  });

  it('does not re-read once the talk has ended', async () => {
    vi.useFakeTimers();
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded' }));
    await push(audienceState({ seq: 51, revision: 12, phase: 'ended', current: null }));
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(fake.get).not.toHaveBeenCalled();
  });

  it('stops a failing re-read when the talk ends meanwhile', async () => {
    vi.useFakeTimers();
    fake.get.mockRejectedValue(new TypeError('Failed to fetch'));
    await push(audienceState({ seq: 51, revision: 9 }));
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(fake.get).toHaveBeenCalledTimes(1);

    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded' }));
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(fake.get).toHaveBeenCalledTimes(1);
  });

  it('applies audienceEnded whatever the seq of the last live state', async () => {
    await push(audienceState({ seq: 900 }));
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded' }));
    expect(latest.state.phase).toBe('ended');
    expect(latest.state.current).toBeNull();
  });

  it('ignores a state at or below the seq of audienceEnded, and shows the talk again only for a higher one', async () => {
    await push(audienceState({ seq: 900 }));
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded', seq: 950 }));
    expect(latest.state.phase).toBe('ended');

    // A stalled pod's older live states, sent after the end: both are older than it.
    await push(audienceState({ seq: 940 }));
    await push(audienceState({ seq: 950 }));
    expect(latest.state.phase).toBe('ended');
    expect(latest.state.current).toBeNull();

    // A higher seq is a later session of the deck.
    await push(audienceState({ seq: 951 }));
    expect(latest.state.phase).toBe('live');
  });

  it('keeps applying states after an audienceEnded with no seq, as an older server sends it', async () => {
    await push(audienceState({ seq: 900 }));
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded' }));
    await push(audienceState({ seq: 901 }));
    expect(latest.state.phase).toBe('live');
  });

  it('does not let a JoinAudience that was in flight when the talk ended bring the live state back', async () => {
    await act(() => root.unmount());
    let release!: (state: AudienceState) => void;
    fake.connection.invoke.mockReturnValueOnce(new Promise<AudienceState>((r) => (release = r)));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();

    // The end arrives while the join is still out; the join's answer was read before it and lands late.
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded', seq: 55 }));
    await act(async () => release(audienceState({ seq: 60 })));

    expect(latest.state.phase).toBe('ended');
    expect(latest.state.current).toBeNull();
  });

  it('ignores an audienceEnded older than the state held, so an old end cannot overwrite a newer session', async () => {
    await push(audienceState({ seq: 960 }));
    await act(async () => fake.handlers.audienceEvent({ type: 'audienceEnded', seq: 950 }));
    expect(latest.state.phase).toBe('live');

    // It did not close the door either: the next live state still applies.
    await push(audienceState({ seq: 961 }));
    expect(latest.state.seq).toBe(961);
    expect(latest.state.phase).toBe('live');
  });

  it('applies a state with the held seq when its phase differs, and drops an exact repeat', async () => {
    await push(audienceState({ seq: 50, phase: 'lobby', current: null }));
    expect(latest.state.phase).toBe('lobby');

    await push(audienceState({ seq: 50, phase: 'lobby', current: null, revision: 99 }));
    expect(fake.get).not.toHaveBeenCalled();

    await push(audienceState({ seq: 50, phase: 'live' }));
    expect(latest.state.phase).toBe('live');
  });

  it('does not throw when an invoke is cancelled by a reconnect, and stays reconnecting', async () => {
    await act(() => root.unmount());
    let cancel!: (error: Error) => void;
    fake.connection.invoke.mockReturnValueOnce(new Promise<AudienceState>((_, r) => (cancel = r)));
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();

    await act(async () => fake.handlers.reconnecting());
    await act(async () =>
      cancel(new Error('Invocation canceled due to the underlying connection being closed.')),
    );
    expect(latest.status).toBe('reconnecting');
  });

  it('treats an invoke rejected while not connected as a connection error, not a failure', async () => {
    await act(() => root.unmount());
    fake.connection.invoke.mockRejectedValueOnce(
      new Error("Cannot send data if the connection is not in the 'Connected' State."),
    );
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
    expect(latest.status).toBe('connecting');
  });

  it('makes no call when a throttled rejoin timer would fire after the connection closed', async () => {
    vi.useFakeTimers();
    random.current = () => 0.5;
    await act(async () => fake.handlers.reconnecting());
    fake.connection.invoke.mockRejectedValueOnce(hubRefusal('too_many_attempts'));
    await act(async () => fake.handlers.reconnected());
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(latest.status).toBe('reconnecting');

    fake.connection.invoke.mockClear();
    await act(async () => fake.handlers.close());
    await act(async () => vi.advanceTimersByTimeAsync(THROTTLED_RETRY_MS + SLOW_JITTER_MS));
    expect(fake.connection.invoke).not.toHaveBeenCalled();
    expect(latest.status).toBe('offline');
  });

  it('makes no call when the connection drops again before the rejoin timer fires', async () => {
    vi.useFakeTimers();
    random.current = () => 0.9;
    fake.connection.invoke.mockClear();
    await act(async () => fake.handlers.reconnecting());
    await act(async () => fake.handlers.reconnected());
    await act(async () => fake.handlers.reconnecting());
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(fake.connection.invoke).not.toHaveBeenCalled();
    expect(latest.status).toBe('reconnecting');
  });

  it('makes no call when the rejoin timer fires on a connection that is not connected', async () => {
    vi.useFakeTimers();
    random.current = () => 0.9;
    fake.connection.invoke.mockClear();
    await act(async () => fake.handlers.reconnected());
    fake.connection.state = 'Reconnecting';
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(fake.connection.invoke).not.toHaveBeenCalled();
  });

  it('throws an unnamed HubException for the error boundary', async () => {
    await act(() => root.unmount());
    fake.connection.invoke.mockRejectedValueOnce(
      new Error(
        "An unexpected error occurred invoking 'JoinAudience' on the server. HubException: ",
      ),
    );
    const errors: unknown[] = [];
    class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch(error: unknown) {
        errors.push(error);
      }
      render() {
        return this.state.failed ? null : this.props.children;
      }
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(createElement(Catch, null, createElement(Probe, { report }))),
    );
    await flush();
    quiet.mockRestore();
    expect(errors).toHaveLength(1);
  });

  it('waits a random extra before a re-read', async () => {
    vi.useFakeTimers();
    random.current = () => 0.99;
    await push(audienceState({ seq: 51, revision: 9 }));
    expect(fake.get).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(fake.get).toHaveBeenCalledTimes(1);
  });

  it('waits a random extra before rejoining after a reconnect', async () => {
    vi.useFakeTimers();
    random.current = () => 0.9;
    fake.connection.invoke.mockClear();
    await act(async () => fake.handlers.reconnecting());
    await act(async () => fake.handlers.reconnected());
    expect(fake.connection.invoke).not.toHaveBeenCalled();
    expect(latest.status).toBe('reconnecting');

    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(fake.connection.invoke).toHaveBeenCalledTimes(1);
    expect(latest.status).toBe('live');
  });

  it('keeps the screen with the banner and rejoins later when the rejoin is throttled', async () => {
    vi.useFakeTimers();
    random.current = () => 0.5;
    await act(async () => fake.handlers.reconnecting());
    fake.connection.invoke.mockRejectedValueOnce(hubRefusal('too_many_attempts'));
    fake.connection.invoke.mockResolvedValueOnce(audienceState({ seq: 70 }));
    await act(async () => fake.handlers.reconnected());
    await act(async () => vi.advanceTimersByTimeAsync(JITTER_MS));
    expect(latest.status).toBe('reconnecting');
    expect(latest.state.seq).toBe(50);

    await act(async () => vi.advanceTimersByTimeAsync(THROTTLED_RETRY_MS + SLOW_JITTER_MS));
    expect(latest.status).toBe('live');
    expect(latest.state.seq).toBe(70);
  });

  it('does not let an older re-read replace a newer view when two finish out of order', async () => {
    const releases: Record<number, (view: GuestView) => void> = {};
    fake.get.mockImplementation(
      () =>
        new Promise<GuestView>((resolve) => (releases[Object.keys(releases).length + 8] = resolve)),
    );
    await push(audienceState({ seq: 51, revision: 8 }));
    await push(audienceState({ seq: 52, revision: 9 }));
    const at = (revision: number, title: string) => ({
      ...guestView('live'),
      deckTitle: title,
      state: audienceState({ revision }),
    });

    await act(async () => releases[9](at(9, 'Newer')));
    await act(async () => releases[8](at(8, 'Older')));

    expect(latest.view.deckTitle).toBe('Newer');
  });

  it('updates nothing after unmount and stops the connection', async () => {
    await act(() => root.unmount());
    expect(fake.connection.stop).toHaveBeenCalled();
    const before = seen.current;
    await act(async () => fake.handlers.audienceEvent(audienceState({ seq: 99 })));
    await act(async () => fake.handlers.close());
    expect(seen.current).toBe(before);
    root = createRoot(document.createElement('div'));
  });

  it('reconnects for a new code', async () => {
    fake.connection.invoke.mockClear();
    const view = guestView('live');
    function Other() {
      const audience = useAudience('111111', view, () => 0);
      useEffect(() => report(audience));
      return null;
    }
    await act(() => root.unmount());
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Other)));
    await flush();
    expect(fake.connection.invoke).toHaveBeenCalledExactlyOnceWith('JoinAudience', '111111');
  });
});

// SW-883 K5: the phone's language. The first join is JoinAudience, then SetLanguage when the phone wants another language
// than the primary (en in the sample), and both again after a reconnect. Every re-read carries the language as the path prefix.
describe('useAudience language', () => {
  const thai = audienceState({ seq: 51, language: { code: 'th', fallbackLines: 2 } });
  const english = audienceState({ seq: 50, language: { code: 'en', fallbackLines: 0 } });
  const mountIn = async (language: string | null) => {
    await act(async () => root.unmount());
    start.current = language;
    fake.connection.invoke.mockReset();
    fake.connection.invoke.mockImplementation(async (method: string) =>
      method === 'SetLanguage' ? thai : english,
    );
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
  };

  it('calls SetLanguage after JoinAudience and lands on its answer', async () => {
    await mountIn('th');

    expect(fake.connection.invoke.mock.calls).toEqual([
      ['JoinAudience', '482913'],
      ['SetLanguage', '482913', 'th'],
    ]);
    expect(latest.state.language?.code).toBe('th');
    expect(latest.status).toBe('live');
  });

  it('holds the first render until SetLanguage answers', async () => {
    let answer: (state: AudienceState) => void = () => undefined;
    await act(async () => root.unmount());
    start.current = 'th';
    fake.connection.invoke.mockReset();
    fake.connection.invoke.mockImplementation((method: string) =>
      method === 'SetLanguage' ? new Promise<AudienceState>((done) => (answer = done)) : english,
    );
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { report })));
    await flush();
    expect(latest.status).toBe('connecting');

    await act(async () => answer(thai));
    expect(latest.status).toBe('live');
    expect(latest.state.language?.code).toBe('th');
  });

  it('does not call SetLanguage for the primary language', async () => {
    await mountIn('en');

    expect(fake.connection.invoke).toHaveBeenCalledExactlyOnceWith('JoinAudience', '482913');
  });

  it('calls both again after a reconnect', async () => {
    await mountIn('th');
    fake.connection.invoke.mockClear();

    await act(async () => fake.handlers.reconnected());
    await flush();

    expect(fake.connection.invoke.mock.calls).toEqual([
      ['JoinAudience', '482913'],
      ['SetLanguage', '482913', 'th'],
    ]);
  });

  it('throws a SetLanguage refusal on join for the error boundary, like a JoinAudience refusal', async () => {
    await act(async () => root.unmount());
    start.current = 'th';
    fake.connection.invoke.mockReset();
    fake.connection.invoke.mockImplementation(async (method: string) => {
      if (method === 'SetLanguage') throw hubRefusal('not_joined');
      return english;
    });
    const errors: unknown[] = [];
    class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch(error: unknown) {
        errors.push(error);
      }
      render() {
        return this.state.failed ? null : this.props.children;
      }
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(createElement(Catch, null, createElement(Probe, { report }))),
    );
    await flush();
    quiet.mockRestore();

    expect(errors).toHaveLength(1);
    expect(String(errors[0])).toContain('not_joined');
    expect(fake.connection.invoke).toHaveBeenCalledTimes(2);
  });

  it('setLanguage invokes SetLanguage, lands on the answer and carries the language on re-reads', async () => {
    await mountIn(null);
    fake.connection.invoke.mockResolvedValue(thai);
    fake.get.mockClear();

    await act(async () => latest.setLanguage('th'));
    expect(fake.connection.invoke).toHaveBeenLastCalledWith('SetLanguage', '482913', 'th');
    expect(latest.state.language?.code).toBe('th');

    await push(audienceState({ seq: 52, revision: 9 }));
    expect(fake.get).toHaveBeenLastCalledWith('/th/api/join/482913');
  });

  it('setLanguage rejects when the hub refuses and keeps the state', async () => {
    await mountIn(null);
    fake.connection.invoke.mockRejectedValue(hubRefusal('not_joined'));

    await expect(act(async () => latest.setLanguage('th'))).rejects.toThrow('not_joined');
    expect(latest.state.language?.code).toBe('en');
  });

  it('re-reads without a language query while the phone has none', async () => {
    await mountIn(null);
    fake.get.mockClear();

    await push(audienceState({ seq: 52, revision: 9 }));
    expect(fake.get).toHaveBeenLastCalledWith('/api/join/482913');
  });

  it('useAudience_WhenCaptionsStateArrivesBeforeSubscribe_ShouldKeepItAsLatest', async () => {
    expect(latest.captions.latestState).toBeNull();
    const state = captionsState('pausedLeftApp');
    await act(async () => void fake.handlers.audienceEvent(state));

    expect(latest.captions.latestState).toEqual(state);
    const heard: unknown[] = [];
    latest.captions.subscribe((event) => heard.push(event));
    expect(heard).toEqual([]);
  });

  it('hands each caption and captionsState to a subscriber, and stops after it unsubscribes', async () => {
    const heard: unknown[] = [];
    const unsubscribe = latest.captions.subscribe((event) => heard.push(event));
    const line = captionLine('finalTranslated', { lang: 'en' });
    const state = captionsState('reconnecting');
    await act(async () => void fake.handlers.audienceEvent(line));
    await act(async () => void fake.handlers.audienceEvent(state));
    expect(heard).toEqual([line, state]);

    unsubscribe();
    await act(async () => void fake.handlers.audienceEvent(captionLine('partial')));
    expect(heard).toHaveLength(2);
  });

  it('useAudience_WhenRoomGoesOffWhileAway_ShouldClearCaptionsOnRejoin', async () => {
    const live = captionsState('pausedLeftApp', { state: 'live', pausedBy: null });
    const heard: unknown[] = [];
    latest.captions.subscribe((event) => heard.push(event));
    await act(async () => void fake.handlers.audienceEvent(live));
    expect(latest.captions.latestState).toEqual(live);

    await act(async () => fake.handlers.reconnecting());
    // The room goes off while the guest is away: the rejoin brings no catch-up.
    await act(async () => fake.handlers.reconnected());
    await flush();

    expect(latest.captions.latestState).toBeNull();
    expect(heard.at(-1)).toEqual(
      captionsState('pausedLeftApp', {
        state: 'off',
        pausedBy: null,
        listening: [],
        speakerName: null,
      }),
    );
  });

  describe('catch-up lines', () => {
    const final = (seq: number, lang: string, overrides = {}) =>
      captionLine('finalTranslated', { seq, lang, ...overrides });
    const send = (event: unknown) => act(async () => void fake.handlers.audienceEvent(event));
    const seqs = () => latest.captions.latestLines?.map((line) => line.seq);

    it('useAudience_WhenFinalsArriveInPrimary_ShouldKeepLastThreeBySeq', async () => {
      for (const seq of [7, 5, 6, 8, 4]) await send(final(seq, 'en'));
      expect(seqs()).toEqual([6, 7, 8]);
    });

    it('useAudience_WhenFinalIsRevised_ShouldKeepTheHigherRevision', async () => {
      await send(final(5, 'en', { text: 'a' }));
      await send(final(5, 'en', { text: 'b', revision: 1 }));
      await send(final(5, 'en', { text: 'c', revision: 0 }));
      expect(latest.captions.latestLines?.map((line) => line.text)).toEqual(['b']);
    });

    it('useAudience_WhenFinalsAreInAnotherLanguage_ShouldDropThem', async () => {
      await send(final(5, 'en'));
      await send(final(6, 'th'));
      expect(seqs()).toEqual([5]);
    });

    it('useAudience_WhenPartialArrives_ShouldNotKeepIt', async () => {
      await send(captionLine('partial', { seq: 9, lang: 'en' }));
      expect(seqs()).toEqual([]);
    });

    it('useAudience_WhenFinalsSentDuringSetLanguage_ShouldKeepThem', async () => {
      await mountIn(null);
      fake.connection.invoke.mockImplementation(async (method: string) => {
        if (method === 'SetLanguage') {
          fake.handlers.audienceEvent(final(5, 'th'));
          fake.handlers.audienceEvent(final(6, 'th'));
          return thai;
        }
        return audienceState({ seq: 50 });
      });
      await act(async () => latest.setLanguage('th'));
      expect(seqs()).toEqual([5, 6]);
    });

    it('useAudience_WhenSetLanguageIsRefused_ShouldStayInTheFormerLanguage', async () => {
      await mountIn(null);
      await send(final(5, 'en'));
      await send(final(6, 'th'));
      fake.connection.invoke.mockRejectedValue(hubRefusal('not_joined'));
      await expect(act(async () => latest.setLanguage('th'))).rejects.toThrow('not_joined');
      expect(seqs()).toEqual([5]);
    });

    it('useAudience_WhenJoiningInNonPrimaryLanguage_ShouldShowOnlyThatLanguage', async () => {
      start.current = 'th';
      fake.connection.invoke.mockImplementation(async (method: string) => {
        if (method === 'JoinAudience') {
          fake.handlers.audienceEvent(final(5, 'en'));
          return audienceState({ seq: 50 });
        }
        fake.handlers.audienceEvent(final(5, 'th'));
        return thai;
      });
      await act(async () => root.unmount());
      root = createRoot(document.createElement('div'));
      await act(async () => root.render(createElement(Probe, { report })));
      await flush();
      expect(latest.captions.latestLines?.map((line) => line.lang)).toEqual(['th']);
    });

    it('useAudience_WhenFinalIsInAnotherLanguage_ShouldNotReachSubscribers', async () => {
      const heard: unknown[] = [];
      latest.captions.subscribe((event) => heard.push(event));
      await send(final(5, 'th'));
      await send(final(6, 'en'));
      await send(captionLine('partial', { seq: 7, lang: 'th' }));
      expect(heard.map((event) => (event as { seq: number }).seq)).toEqual([6]);
    });

    it('useAudience_WhenLanguageChanges_ShouldChangeTheLanguageKey', async () => {
      await mountIn(null);
      expect(latest.captions.languageKey).toBe('en');
      await act(async () => latest.setLanguage('th'));
      expect(latest.captions.languageKey).toBe('th');
    });

    it('useAudience_WhenRejoining_ShouldStartTheCatchUpAgain', async () => {
      await send(final(5, 'en'));
      await act(async () => fake.handlers.reconnecting());
      await act(async () => fake.handlers.reconnected());
      await flush();
      expect(seqs()).toEqual([]);
    });
  });
  describe('listening', () => {
    it('useAudience_WhenSetListeningCalled_ShouldInvokeHub', async () => {
      fake.connection.invoke.mockClear();
      await act(async () => latest.setListening(true));
      expect(fake.connection.invoke).toHaveBeenCalledWith('SetListening', '482913', true);
    });
  });
});

describe('useAudience wheel', () => {
  const spinning = (leftMs: number, over: Partial<AudienceState> = {}, id?: number) =>
    audienceState({ seq: 51, wheel: spinningWith(leftMs, guestWheel(), id), ...over });
  const showAgain = () =>
    act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  const spin = () => latest.state.wheel?.spin;
  const left = () => spin()!.clock.closesAt - spin()!.clock.now;

  it('stamps a pushed spin', async () => {
    await push(spinning(5_000));

    expect(typeof spin()?.clock.receivedAt).toBe('number');
  });

  it('gives the same spin, restamped, after a reconnect in the middle of it', async () => {
    await push(spinning(5_000));
    const before = spin()!;
    fake.connection.invoke.mockResolvedValue(spinning(3_000));

    await act(async () => void fake.handlers.reconnected());
    await flush();

    expect([spin()!.id, left()]).toEqual([before.id, 3_000]);
    expect(spin()!.clock.receivedAt).toBeGreaterThanOrEqual(before.clock.receivedAt);
  });

  it('takes only the clock from a refresh with the same seq', async () => {
    await push(spinning(5_000));
    const held = latest.state;
    const fresh = spinning(2_000);
    fresh.wheel = { ...fresh.wheel!, on: 1, before: ['Alex Chen'] };
    fake.get.mockResolvedValue({ ...initial, state: { ...fresh, viewers: 99 } });

    await showAgain();
    await flush();

    expect(left()).toBe(2_000);
    expect({ ...latest.state, wheel: { ...latest.state.wheel, spin: undefined } }).toEqual({
      ...held,
      wheel: { ...held.wheel, spin: undefined },
    });
  });

  it('lands a spin that a refresh with the same seq no longer has, and reads no more', async () => {
    await push(spinning(5_000));
    fake.get.mockResolvedValue({
      ...initial,
      state: audienceState({ seq: 51, wheel: { ...guestWheel(), spin: undefined } }),
    });

    await showAgain();
    await flush();
    expect(latest.state.wheel).toBeDefined();
    expect(spin()).toBeUndefined();

    const reads = fake.get.mock.calls.length;
    expect(reads).toBeGreaterThan(0);
    await showAgain();
    await flush();
    expect(fake.get.mock.calls.length).toBe(reads);
  });
});
