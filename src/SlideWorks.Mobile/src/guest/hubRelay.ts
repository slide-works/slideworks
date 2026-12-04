import {
  RELAY_METHODS,
  RELAY_REFUSED,
  type AppToGuest,
  type GuestToApp,
  type RelayMethod,
} from '@slideworks/core/liveSpeech/guestBridge';
import type { GuestConnection, GuestConnectionStatus } from './guestConnection.types';

// The hub messages the page sends (C13, page to app).
export type HubFromPage = Extract<GuestToApp, { type: `hub.${string}` }>;

// The native side of the hub relay (C13): the page's hub calls go to the app's one connection, and its events and
// reconnects come back as messages posted to the page.
export type HubRelay = {
  handle(message: HubFromPage): void;
  dispose(): void;
};

export const RELAY_CLOSED_MESSAGE = 'Connection closed.';

const isRelayMethod = (method: string): method is RelayMethod =>
  (RELAY_METHODS as readonly string[]).includes(method);

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function createHubRelay(
  connection: GuestConnection,
  post: (message: AppToGuest) => void,
): HubRelay {
  // The gen of the page load being served; null before its hub.start and after its hub.stop. Native echoes it, and
  // drops anything that finishes for another one (a reload picks a new gen).
  let current: number | null = null;
  let previous: GuestConnectionStatus = connection.status;

  // The page's JoinAudience and SetLanguage go through the connection's own methods, so it remembers the code and
  // language it restores and queues SetListening behind them (C10). Both carry the talk code first.
  const run = (method: RelayMethod, args: unknown[]): Promise<unknown> => {
    if (method === 'JoinAudience') return connection.join(String(args[0]));
    if (method === 'SetLanguage') return connection.setLanguage(String(args[1]));
    return connection.invoke(method, args);
  };

  const stopEvents = connection.onEvent((event) => {
    if (current === null) return;
    post({ type: 'hub.event', gen: current, method: 'audienceEvent', args: [event] });
  });
  const stopStatus = connection.onStatus((status) => {
    const before = previous;
    previous = status;
    if (current === null) return;
    if (status === 'reconnecting') post({ type: 'hub.reconnecting', gen: current });
    else if (status === 'live' && before === 'reconnecting')
      post({ type: 'hub.reconnected', gen: current });
    else if (status === 'closed')
      post({ type: 'hub.closed', gen: current, message: RELAY_CLOSED_MESSAGE });
  });

  return {
    handle(message) {
      switch (message.type) {
        case 'hub.start':
          current = message.gen;
          if (connection.status === 'closed') {
            post({
              type: 'hub.startFailed',
              gen: message.gen,
              id: message.id,
              message: RELAY_CLOSED_MESSAGE,
            });
            return;
          }
          // Native owns the connection: it is started on the first join, so the page's start never waits for it.
          post({ type: 'hub.started', gen: message.gen, id: message.id });
          if (connection.status === 'reconnecting')
            post({ type: 'hub.reconnecting', gen: message.gen });
          return;
        case 'hub.invoke': {
          const { gen, id, method, args } = message;
          if (gen !== current) return;
          const answer = (result: AppToGuest) => {
            if (gen === current) post(result);
          };
          if (!isRelayMethod(method)) {
            post({ type: 'hub.result', gen, id, ok: false, message: RELAY_REFUSED });
            return;
          }
          run(method, args).then(
            (value) => answer({ type: 'hub.result', gen, id, ok: true, value }),
            (error: unknown) =>
              answer({ type: 'hub.result', gen, id, ok: false, message: messageOf(error) }),
          );
          return;
        }
        case 'hub.send':
          if (message.gen !== current || !isRelayMethod(message.method)) return;
          connection.send(message.method, message.args).catch(() => undefined);
          return;
        case 'hub.stop':
          // The page detaches; the connection stays, because listening needs it.
          if (message.gen !== current) return;
          post({ type: 'hub.closed', gen: message.gen, message: null });
          current = null;
          return;
      }
    },
    dispose() {
      stopEvents();
      stopStatus();
      current = null;
    },
  };
}
