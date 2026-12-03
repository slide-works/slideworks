import type { JoinSummary } from '@slideworks/core/guest';
import type { RelayMethod } from '@slideworks/core/liveSpeech/guestBridge';
import {
  createHubConnection,
  type HubLink,
  type HubConnectionOptions,
} from '@slideworks/core/realtime/hub';
import type { RelayedAudienceState, RelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import type { GuestConnection, GuestConnectionStatus } from './guestConnection.types';

// HttpTransportType.WebSockets | ServerSentEvents | LongPolling, as the web's audience connection offers
// (src/SlideWorks.Client/src/realtime/audienceConnection.ts): a guest may sit behind a network that blocks WebSockets.
// The app doesn't depend on @microsoft/signalr itself, so the enum's values are written out.
export const GUEST_TRANSPORTS = (1 | 2 | 4) as HubConnectionOptions['transport'];

// The web's back-off (useDeckConnection's RETRY_DELAYS_MS); after one pass SignalR stops and the screen shows offline.
const RETRY_DELAYS_MS: readonly number[] = [0, 2000, 5000, 10000, 30000];
export const guestRetryDelayMs = (previousRetryCount: number): number | null =>
  RETRY_DELAYS_MS[previousRetryCount] ?? null;

const AUDIENCE_EVENT = 'audienceEvent';

// What the guest screen holds: the contract's connection plus the two things only its owner does.
export type GuestConnectionHandle = GuestConnection & {
  // The join view the lobby states read once the join HTTP call has answered.
  setView(view: JoinSummary): void;
  // Closes the hub; a later join builds a new one.
  stop(): void;
};

export type GuestConnectionDeps = {
  origin: string;
  // The guest id held for the origin, read when a hub is built (never the bearer).
  guestId: () => string | null;
};

// The one hub connection of an app guest (contract C10). The hub is built on the first join, not before: a join that
// issues a guest id stores it first, and a hub reads the id once when it is built. Every call goes through one queue.
export function createGuestConnection(deps: GuestConnectionDeps): GuestConnectionHandle {
  let hub: HubLink | null = null;
  let status: GuestConnectionStatus = 'connecting';
  let view: JoinSummary | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  const eventListeners = new Set<(e: RelayedEvent) => void>();
  const statusListeners = new Set<(s: GuestConnectionStatus) => void>();

  const setStatus = (next: GuestConnectionStatus) => {
    if (status === next) return;
    status = next;
    for (const listener of [...statusListeners]) listener(next);
  };

  // Runs calls one after another, whatever the earlier one did.
  const enqueue = <T>(call: () => Promise<T>): Promise<T> => {
    const run = tail.then(call, call);
    tail = run.catch(() => undefined);
    return run;
  };

  const build = (): HubLink => {
    const built = createHubConnection({
      auth: { kind: 'guest', origin: deps.origin, guestId: deps.guestId },
      transport: GUEST_TRANSPORTS,
      nextRetryDelayMs: guestRetryDelayMs,
    });
    built.on(AUDIENCE_EVENT, (event: RelayedEvent) => {
      if (hub !== built) return;
      for (const listener of [...eventListeners]) listener(event);
    });
    built.onreconnecting(() => hub === built && setStatus('reconnecting'));
    // TODO: restore JoinAudience, SetLanguage and SetListening here, then tell the page (C10 reconnect order).
    built.onreconnected(() => hub === built && setStatus('live'));
    built.onclose(() => hub === built && setStatus('closed'));
    return built;
  };

  const connected = async (): Promise<HubLink> => {
    if (hub === null) {
      hub = build();
      setStatus('connecting');
      try {
        await hub.start();
      } catch (error) {
        hub = null;
        setStatus('closed');
        throw error;
      }
      setStatus('live');
    }
    return hub;
  };

  const invokeNow = async <T>(method: string, args: unknown[]): Promise<T> =>
    (await connected()).invoke<T>(method, ...args);

  return {
    get status() {
      return status;
    },
    get view() {
      return view;
    },
    join: (code) => enqueue(() => invokeNow<RelayedAudienceState>('JoinAudience', [code])),
    invoke: (method: RelayMethod, args) => enqueue(() => invokeNow(method, args)),
    send: (method: RelayMethod, args) =>
      enqueue(async () => {
        await (await connected()).send(method, ...args);
      }),
    // TODO: remember the language so a reconnect restores it.
    setLanguage: (language) =>
      enqueue(() => invokeNow<RelayedAudienceState>('SetLanguage', [language])),
    // TODO: remember desired listening, and send it again after every join and after a reconnect.
    setListening: (listening) =>
      enqueue(async () => {
        await invokeNow('SetListening', [listening]);
      }),
    onEvent(cb) {
      eventListeners.add(cb);
      return () => void eventListeners.delete(cb);
    },
    onStatus(cb) {
      statusListeners.add(cb);
      return () => void statusListeners.delete(cb);
    },
    setView(next) {
      view = next;
    },
    stop() {
      const closing = hub;
      hub = null;
      if (closing) void closing.stop();
      if (status !== 'closed') setStatus('closed');
    },
  };
}
