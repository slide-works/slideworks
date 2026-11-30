import { HttpTransportType, HubConnectionBuilder, type HubConnection } from '@microsoft/signalr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIENCE_TRANSPORTS,
  audienceRetryDelayMs,
  createAudienceConnection,
} from './audienceConnection';
import { RETRY_DELAYS_MS } from './useDeckConnection';

afterEach(() => vi.restoreAllMocks());

describe('AUDIENCE_TRANSPORTS', () => {
  it('offers WebSockets, Server-Sent Events and long polling', () => {
    expect(AUDIENCE_TRANSPORTS & HttpTransportType.WebSockets).toBeTruthy();
    expect(AUDIENCE_TRANSPORTS & HttpTransportType.ServerSentEvents).toBeTruthy();
    expect(AUDIENCE_TRANSPORTS & HttpTransportType.LongPolling).toBeTruthy();
  });
});

describe('audienceRetryDelayMs', () => {
  it("uses SW-1's delays in order", () => {
    const delays = RETRY_DELAYS_MS.map((_, attempt) => audienceRetryDelayMs(attempt));
    expect(delays).toEqual([...RETRY_DELAYS_MS]);
  });

  it('returns the last delay for the last retry', () => {
    expect(audienceRetryDelayMs(RETRY_DELAYS_MS.length - 1)).toBe(RETRY_DELAYS_MS.at(-1));
  });

  it('stops once every delay has been used', () => {
    expect(audienceRetryDelayMs(RETRY_DELAYS_MS.length)).toBeNull();
    expect(audienceRetryDelayMs(RETRY_DELAYS_MS.length + 7)).toBeNull();
  });
});

describe('createAudienceConnection', () => {
  function fakeBuilds(startResults: boolean[]) {
    const withUrl = vi.spyOn(HubConnectionBuilder.prototype, 'withUrl');
    const withAutomaticReconnect = vi.spyOn(
      HubConnectionBuilder.prototype,
      'withAutomaticReconnect',
    );
    // Building a real connection resolves the relative URL against a browser location, which this environment lacks.
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockImplementation(() => {
      const connects = startResults.shift() ?? true;
      return {
        start: () => (connects ? Promise.resolve() : Promise.reject(new Error('blocked'))),
        stop: () => Promise.resolve(),
        on: () => undefined,
        onclose: () => undefined,
        onreconnecting: () => undefined,
        onreconnected: () => undefined,
      } as unknown as HubConnection;
    });
    return { withUrl, withAutomaticReconnect };
  }

  it('connects to the deck hub with WebSockets and skipNegotiation first and the shared retry delays', async () => {
    const { withUrl, withAutomaticReconnect } = fakeBuilds([]);

    await createAudienceConnection().start();

    expect(withUrl).toHaveBeenCalledExactlyOnceWith('/hubs/deck', {
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
    });
    const policy = withAutomaticReconnect.mock.calls[0][0] as {
      nextRetryDelayInMilliseconds(context: { previousRetryCount: number }): number | null;
    };
    const seen = RETRY_DELAYS_MS.map((_, previousRetryCount) =>
      policy.nextRetryDelayInMilliseconds({ previousRetryCount }),
    );
    expect(seen).toEqual([...RETRY_DELAYS_MS]);
    expect(
      policy.nextRetryDelayInMilliseconds({ previousRetryCount: RETRY_DELAYS_MS.length }),
    ).toBeNull();
  });

  it('falls back to all three negotiated transports when WebSockets cannot connect', async () => {
    const { withUrl } = fakeBuilds([false, true]);

    await createAudienceConnection().start();

    expect(withUrl.mock.calls.map(([, options]) => options)).toEqual([
      { transport: HttpTransportType.WebSockets, skipNegotiation: true },
      { transport: AUDIENCE_TRANSPORTS },
    ]);
  });

  it('delivers a handler registered while the connection is still starting', async () => {
    const registered: string[] = [];
    let finish: () => void = () => undefined;
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockImplementation(
      () =>
        ({
          start: () => new Promise<void>((resolve) => (finish = resolve)),
          stop: () => Promise.resolve(),
          on: (method: string) => registered.push(method),
          onclose: () => undefined,
          onreconnecting: () => undefined,
          onreconnected: () => undefined,
        }) as unknown as HubConnection,
    );
    const connection = createAudienceConnection();
    const starting = connection.start();

    connection.on('audienceEvent', () => undefined);
    finish();
    await starting;

    expect(registered).toEqual(['audienceEvent']);
  });
});
