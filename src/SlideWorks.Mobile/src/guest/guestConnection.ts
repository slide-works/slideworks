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
const STOPPED_MESSAGE = 'The guest connection was stopped.';

// What the guest screen holds: the contract's connection plus the two things only its owner does.
export type GuestConnectionHandle = GuestConnection & {
  // The join view the lobby states read once the join HTTP call has answered.
  setView(view: JoinSummary): void;
  // Closes the hub; a later join builds a new one.
  stop(): void;
  // Native only, not a C10 event (the relay never sees it): the answer of the JoinAudience a reconnect's restore made,
  // for the lobby states, which are not behind the relay.
  onRestored(cb: (state: RelayedAudienceState) => void): () => void;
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
  // Bumped by stop(): work queued or starting before a stop never reconnects or sets live.
  let generation = 0;
  let joinedCode: string | null = null;
  let listening = false;
  // The language the page last relayed, restored after a reconnect.
  let language: string | null = null;
  const eventListeners = new Set<(e: RelayedEvent) => void>();
  const restoredListeners = new Set<(state: RelayedAudienceState) => void>();
  const statusListeners = new Set<(s: GuestConnectionStatus) => void>();

  const setStatus = (next: GuestConnectionStatus) => {
    if (status === next) return;
    status = next;
    for (const listener of [...statusListeners]) listener(next);
  };

  // Runs calls one after another, whatever the earlier one did.
  const enqueue = <T>(call: () => Promise<T>): Promise<T> => {
    const queuedIn = generation;
    const guarded = () =>
      queuedIn === generation ? call() : Promise.reject<T>(new Error(STOPPED_MESSAGE));
    const run = tail.then(guarded, guarded);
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
    // The status stays 'reconnecting' until the restore has run, so whoever hears 'live' (the page, through the relay)
    // rejoins behind it in the same queue.
    built.onreconnected(() => {
      if (hub === built) void restore(built);
    });
    built.onclose(() => hub === built && setStatus('closed'));
    return built;
  };

  // C10 reconnect order: JoinAudience, SetLanguage (the last language the page relayed), SetListening(true) when
  // listening. A refused step ends the restore: the later ones would only be refused too, and the page's own rejoin
  // shows the guest the refusal. Either way the connection is live again afterwards.
  const restore = async (built: HubLink): Promise<void> => {
    let restored: RelayedAudienceState | null = null;
    try {
      await enqueue(async () => {
        if (hub !== built || joinedCode === null) return;
        const code = joinedCode;
        try {
          restored = await built.invoke<RelayedAudienceState>('JoinAudience', code);
          if (language !== null) await built.invoke('SetLanguage', code, language);
          if (listening) await built.invoke('SetListening', code, true);
        } catch {
          // Left to the page's rejoin.
        }
      });
    } catch {
      return; // stopped meanwhile
    }
    // Only the same hub, still reconnecting: a close during the restore stays closed.
    if (hub !== built || status !== 'reconnecting') return;
    if (restored !== null) for (const listener of [...restoredListeners]) listener(restored);
    setStatus('live');
  };

  const connected = async (): Promise<HubLink> => {
    if (hub === null) {
      const startedIn = generation;
      const built = build();
      hub = built;
      setStatus('connecting');
      try {
        await built.start();
      } catch (error) {
        if (startedIn === generation) {
          hub = null;
          setStatus('closed');
        }
        throw error;
      }
      if (startedIn !== generation) {
        // stop() came while the hub was starting: close what it opened, and stay closed.
        void built.stop();
        throw new Error(STOPPED_MESSAGE);
      }
      setStatus('live');
    }
    return hub;
  };

  const invokeNow = async <T>(method: string, args: unknown[]): Promise<T> =>
    (await connected()).invoke<T>(method, ...args);

  const requireCode = (): string => {
    if (joinedCode === null) throw new Error('The guest has not joined a talk yet.');
    return joinedCode;
  };

  // C1's refusals: the client keeps desired listening true and sends it again on the next join.
  const isListeningRefusal = (error: unknown): boolean =>
    error instanceof Error &&
    /HubException: (no_guest|too_many_attempts|no_session|not_joined)$/.test(error.message);

  // Inside the operation of the relayed join or language call, so that call resolves only after it.
  const resendListening = async (): Promise<void> => {
    if (!listening) return;
    try {
      await invokeNow('SetListening', [requireCode(), true]);
    } catch (error) {
      if (!isListeningRefusal(error)) throw error;
    }
  };

  return {
    get status() {
      return status;
    },
    get view() {
      return view;
    },
    join: (code) =>
      enqueue(async () => {
        joinedCode = code;
        const state = await invokeNow<RelayedAudienceState>('JoinAudience', [code]);
        await resendListening();
        return state;
      }),
    invoke: (method: RelayMethod, args) => enqueue(() => invokeNow(method, args)),
    send: (method: RelayMethod, args) =>
      enqueue(async () => {
        await (await connected()).send(method, ...args);
      }),
    setLanguage: (chosen) =>
      enqueue(async () => {
        // The desired language is the page's last call, so a call that fails in an outage is restored afterwards.
        language = chosen;
        let state: RelayedAudienceState;
        try {
          state = await invokeNow<RelayedAudienceState>('SetLanguage', [requireCode(), chosen]);
        } catch (error) {
          await resendListening().catch(() => undefined);
          throw error;
        }
        await resendListening();
        return state;
      }),
    setListening: (wanted) => {
      // The desired state is set at once, so a re-send after a join in flight reads the latest choice.
      listening = wanted;
      return enqueue(async () => {
        await invokeNow('SetListening', [requireCode(), wanted]);
      });
    },
    onEvent(cb) {
      eventListeners.add(cb);
      return () => void eventListeners.delete(cb);
    },
    onStatus(cb) {
      statusListeners.add(cb);
      return () => void statusListeners.delete(cb);
    },
    onRestored(cb) {
      restoredListeners.add(cb);
      return () => void restoredListeners.delete(cb);
    },
    setView(next) {
      view = next;
    },
    stop() {
      generation += 1;
      const closing = hub;
      hub = null;
      if (closing) void closing.stop();
      if (status !== 'closed') setStatus('closed');
    },
  };
}
