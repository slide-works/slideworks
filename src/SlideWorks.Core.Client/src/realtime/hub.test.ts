import { HttpTransportType, HubConnectionBuilder, type HubConnection } from '@microsoft/signalr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureTestPlatform } from '../test-support/testPlatform';
import { DECK_HUB_PATH, createHubConnection } from './hub';

type ConnectionOptions = {
  transport: HttpTransportType;
  skipNegotiation?: boolean;
  accessTokenFactory?: () => string;
};

type FakeConnection = {
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  invoke: ReturnType<typeof vi.fn>;
  onclose: ReturnType<typeof vi.fn>;
  onreconnecting: ReturnType<typeof vi.fn>;
  onreconnected: ReturnType<typeof vi.fn>;
};

let withUrl: ReturnType<typeof spyOnWithUrl>;
// What each next started connection does: true connects, false fails to start. Defaults to connecting.
let startResults: boolean[];
let built: FakeConnection[];

function spyOnWithUrl() {
  return vi.spyOn(HubConnectionBuilder.prototype, 'withUrl');
}

beforeEach(() => {
  withUrl = spyOnWithUrl();
  startResults = [];
  built = [];
  // Building a real connection would need a reachable server; the URL and options are what the tests check.
  vi.spyOn(HubConnectionBuilder.prototype, 'build').mockImplementation(() => {
    const connects = startResults.shift() ?? true;
    const fake: FakeConnection = {
      start: vi.fn(() => (connects ? Promise.resolve() : Promise.reject(new Error('blocked')))),
      stop: vi.fn(() => Promise.resolve()),
      on: vi.fn(),
      invoke: vi.fn(() => Promise.resolve('answer')),
      onclose: vi.fn(),
      onreconnecting: vi.fn(),
      onreconnected: vi.fn(),
    };
    built.push(fake);
    return fake as unknown as HubConnection;
  });
});
afterEach(() => vi.restoreAllMocks());

const optionsOfCall = (call: number) =>
  (withUrl.mock.calls[call] as unknown as [string, ConnectionOptions])[1];
// The options of the connection start() opens first.
const urlAndOptions = () => withUrl.mock.calls[0] as unknown as [string, ConnectionOptions];

describe('hub', () => {
  it('ambient connects to the same-origin deck hub with no token', async () => {
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: () => null,
    });

    await link.start();

    expect(withUrl).toHaveBeenCalledExactlyOnceWith(DECK_HUB_PATH, {
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
    });
  });

  it('bearer uses apiOrigin and accessTokenFactory', async () => {
    configureTestPlatform();
    let secret: string | null = 'swd_first';

    const link = createHubConnection({
      auth: { kind: 'bearer', secret: () => secret },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: () => null,
    });

    await link.start();
    const [url, options] = urlAndOptions();
    expect(url).toBe('https://signed-in.example/hubs/deck');
    expect(options.transport).toBe(HttpTransportType.WebSockets);
    expect(options.skipNegotiation).toBe(true);
    expect(await options.accessTokenFactory?.()).toBe('swd_first');
    secret = null;
    expect(await options.accessTokenFactory?.()).toBe('');
  });

  it('guest adds guest query for its origin', async () => {
    configureTestPlatform();

    const link = createHubConnection({
      auth: {
        kind: 'guest',
        origin: 'https://talk.example',
        guestId: () => '0123456789abcdef0123456789abcdef',
      },
      transport: HttpTransportType.LongPolling,
      nextRetryDelayMs: () => null,
    });

    await link.start();
    const [url, options] = urlAndOptions();
    expect(url).toBe('https://talk.example/hubs/deck?guest=0123456789abcdef0123456789abcdef');
    expect(options).toEqual({ transport: HttpTransportType.LongPolling });
  });

  it('guest without an id connects with no guest query', async () => {
    const link = createHubConnection({
      auth: { kind: 'guest', origin: 'https://talk.example', guestId: () => null },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: () => null,
    });

    await link.start();

    expect(urlAndOptions()[0]).toBe('https://talk.example/hubs/deck');
  });

  it('reconnects with the given delays', async () => {
    const withAutomaticReconnect = vi.spyOn(
      HubConnectionBuilder.prototype,
      'withAutomaticReconnect',
    );

    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: (count) => (count < 2 ? count * 1000 : null),
    });
    await link.start();

    const policy = withAutomaticReconnect.mock.calls[0][0] as {
      nextRetryDelayInMilliseconds(context: { previousRetryCount: number }): number | null;
    };
    const seen = [0, 1, 2].map((previousRetryCount) =>
      policy.nextRetryDelayInMilliseconds({ previousRetryCount }),
    );
    expect(seen).toEqual([0, 1000, null]);
  });

  it('opens with WebSockets and skipNegotiation first, then the negotiated transports', async () => {
    startResults = [false, true];
    const negotiated =
      HttpTransportType.WebSockets |
      HttpTransportType.ServerSentEvents |
      HttpTransportType.LongPolling;
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: negotiated,
      nextRetryDelayMs: () => null,
    });

    await link.start();

    expect(optionsOfCall(0)).toEqual({
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
    });
    expect(optionsOfCall(1)).toEqual({ transport: negotiated });
    expect(built).toHaveLength(2);
  });

  it('does not fall back when WebSockets with skipNegotiation connects', async () => {
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets | HttpTransportType.LongPolling,
      nextRetryDelayMs: () => null,
    });

    await link.start();

    expect(withUrl).toHaveBeenCalledTimes(1);
  });

  it('starts negotiated only when the transports leave out WebSockets', async () => {
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.LongPolling,
      nextRetryDelayMs: () => null,
    });

    await link.start();

    expect(withUrl).toHaveBeenCalledExactlyOnceWith(DECK_HUB_PATH, {
      transport: HttpTransportType.LongPolling,
    });
  });

  it('rejects with the last error when every attempt fails to start', async () => {
    startResults = [false, false];
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: () => null,
    });

    await expect(link.start()).rejects.toThrow('blocked');
    expect(built).toHaveLength(2);
  });

  it('tries WebSockets with skipNegotiation first again on the next start, keeping the fallback order', async () => {
    startResults = [false, true, false, true];
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets | HttpTransportType.LongPolling,
      nextRetryDelayMs: () => null,
    });
    await link.start();
    await link.stop();

    await link.start();

    const skipped = [0, 1, 2, 3].map((call) => optionsOfCall(call).skipNegotiation === true);
    expect(skipped).toEqual([true, false, true, false]);
  });

  it('gives handlers and calls to the connection that started', async () => {
    startResults = [false, true];
    const link = createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: () => null,
    });
    const handler = vi.fn();
    const closed = vi.fn();
    link.on('deckEvent', handler);
    link.onclose(closed);

    await link.start();

    expect(built[1].on).toHaveBeenCalledWith('deckEvent', handler);
    expect(built[1].onclose).toHaveBeenCalledWith(closed);
    expect(await link.invoke('JoinDeck', 'd1')).toBe('answer');
    expect(built[1].invoke).toHaveBeenCalledWith('JoinDeck', 'd1');
  });

  // A connection whose start() the test settles by hand.
  function deferStarts() {
    const pending: Array<{ resolve(): void; reject(error: Error): void }> = [];
    const waiters: Array<{ count: number; resolve(): void }> = [];
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockImplementation(() => {
      const fake: FakeConnection = {
        start: vi.fn(
          () =>
            new Promise<void>((resolve, reject) => {
              pending.push({ resolve, reject });
            }),
        ),
        stop: vi.fn(() => Promise.resolve()),
        on: vi.fn(),
        invoke: vi.fn(() => Promise.resolve('answer')),
        onclose: vi.fn(),
        onreconnecting: vi.fn(),
        onreconnected: vi.fn(),
      };
      built.push(fake);
      for (const waiter of waiters) if (built.length >= waiter.count) waiter.resolve();
      return fake as unknown as HubConnection;
    });
    // Resolves once the count-th connection has been built.
    const whenBuilt = (count: number) =>
      new Promise<void>((resolve) => {
        if (built.length >= count) resolve();
        else waiters.push({ count, resolve });
      });
    return Object.assign(pending, { whenBuilt });
  }

  const wsOnly = () =>
    createHubConnection({
      auth: { kind: 'ambient' },
      transport: HttpTransportType.WebSockets,
      nextRetryDelayMs: () => null,
    });

  it('gives a handler registered while the first attempt starts to that attempt', async () => {
    const pending = deferStarts();
    const link = wsOnly();
    const starting = link.start();
    const handler = vi.fn();

    link.on('deckEvent', handler);
    link.onclose(vi.fn());
    pending[0].resolve();
    await starting;

    expect(built).toHaveLength(1);
    expect(built[0].on).toHaveBeenCalledWith('deckEvent', handler);
    expect(built[0].onclose).toHaveBeenCalledTimes(1);
  });

  it('gives a handler registered while the first attempt starts to the fallback that connects', async () => {
    const pending = deferStarts();
    const link = wsOnly();
    const starting = link.start();
    const handler = vi.fn();

    link.on('deckEvent', handler);
    const fallbackBuilt = pending.whenBuilt(2);
    pending[0].reject(new Error('blocked'));
    await fallbackBuilt;
    expect(built).toHaveLength(2);
    pending[1].resolve();
    await starting;

    expect(built[1].on).toHaveBeenCalledWith('deckEvent', handler);
  });

  it('stops the connection that is starting, and starts no fallback', async () => {
    const pending = deferStarts();
    const link = wsOnly();
    const starting = link.start();
    const outcome = starting.catch((error: Error) => error.message);

    await link.stop();
    pending[0].reject(new Error('stopped'));

    expect(await outcome).toBe('stopped');
    expect(built).toHaveLength(1);
    expect(built[0].stop).toHaveBeenCalledTimes(1);
    expect(link.state).toBe('Disconnected');
  });

  it('stops a connection that finished starting after stop was called', async () => {
    const pending = deferStarts();
    const link = wsOnly();
    const starting = link.start();

    await link.stop();
    pending[0].resolve();
    await starting;

    expect(built[0].stop).toHaveBeenCalledTimes(2);
    expect(link.state).toBe('Disconnected');
  });

  it('gives two starts at once one connection', async () => {
    const pending = deferStarts();
    const link = wsOnly();

    const first = link.start();
    const second = link.start();
    expect(second).toBe(first);
    pending[0].resolve();
    await Promise.all([first, second]);

    expect(built).toHaveLength(1);
    expect(built[0].stop).not.toHaveBeenCalled();
  });

  it('leaves only the new connection current when stop and start overlap a pending start', async () => {
    const pending = deferStarts();
    const link = wsOnly();
    const first = link.start();
    const firstOutcome = first.catch((error: Error) => error.message);

    await link.stop();
    const second = link.start();
    expect(built).toHaveLength(2);
    pending[1].resolve();
    await second;
    // The superseded attempt settles last, and must neither become current nor leave its connection up.
    pending[0].resolve();
    await first;

    expect(await firstOutcome).toBeUndefined();
    expect(built[0].stop).toHaveBeenCalledTimes(2);
    expect(built[1].stop).not.toHaveBeenCalled();
    expect(await link.invoke('JoinDeck', 'd1')).toBe('answer');
    expect(built[1].invoke).toHaveBeenCalledWith('JoinDeck', 'd1');
    expect(built[0].invoke).not.toHaveBeenCalled();
  });
});
