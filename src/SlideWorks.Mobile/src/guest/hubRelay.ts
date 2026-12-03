import {
  RELAY_GONE,
  type AppToGuest,
  type GuestToApp,
} from '@slideworks/core/liveSpeech/guestBridge';
import type { GuestConnection } from './guestConnection.types';

// The hub messages the page sends (C13, page to app).
export type HubFromPage = Extract<GuestToApp, { type: `hub.${string}` }>;

// The native side of the hub relay (C13): the page's hub calls go to the app's one connection, and its events and
// reconnects come back as messages posted to the page.
export type HubRelay = {
  handle(message: HubFromPage): void;
  dispose(): void;
};

export function createHubRelay(
  _connection: GuestConnection,
  post: (message: AppToGuest) => void,
): HubRelay {
  return {
    // TODO: relay hub.start, hub.invoke, hub.send and hub.stop to the connection with generations, forward its events
    // and reconnects, and re-send SetListening after every relayed join. Until then the page's start fails.
    handle(message) {
      if (message.type === 'hub.start')
        post({ type: 'hub.startFailed', gen: message.gen, id: message.id, message: RELAY_GONE });
    },
    dispose() {},
  };
}
