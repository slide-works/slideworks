import { HttpTransportType } from '@microsoft/signalr';
import { bridgeAvailable } from '@slideworks/core/liveSpeech/guestBridge';
import { createHubConnection, type HubLink } from '@slideworks/core/realtime/hub';
import { createRelayLink, type RelayWindow } from './relayLink';
import { RETRY_DELAYS_MS } from './useDeckConnection';

// The guest page's own hub connection (SW-5 J5, D7). It tries WebSockets with skipNegotiation first, which needs no sticky
// sessions across pods (D20). Guests are not signed in and may sit behind a network that blocks WebSockets, so when that
// fails it falls back to the negotiated transports: all three, which SignalR tries in the order of the server's negotiate
// answer, WebSockets, then Server-Sent Events, then long polling (those need affinity with more than one pod). The signed-in pages use useDeckConnection instead.
export const AUDIENCE_TRANSPORTS =
  HttpTransportType.WebSockets | HttpTransportType.ServerSentEvents | HttpTransportType.LongPolling;

// Seconds-scale back-off for a dropped connection, the same delays SW-1's shared connection uses. After one pass through
// them it returns null, so SignalR stops retrying and closes the connection, which is what lets the guest page show
// offline.
export function audienceRetryDelayMs(previousRetryCount: number): number | null {
  return RETRY_DELAYS_MS[previousRetryCount] ?? null;
}

// The browser sends the sw_guest cookie on the negotiate request and on every later request of the same origin, so there
// is no token to pass. JoinAudience (J4) decides what a guest may see.
//
// In the app (C7's bridge is detected) the page opens no hub connection: its calls go to the app's one native connection
// through the relay link (C13).
type AppWindow = Partial<RelayWindow> & { slideWorksApp?: { bridge?: unknown } };

export function createAudienceConnection(win: AppWindow = window): HubLink {
  if (
    bridgeAvailable({
      slideWorksApp: win.slideWorksApp,
      ReactNativeWebView: win.ReactNativeWebView,
    })
  )
    return createRelayLink({ win: win as RelayWindow });
  return createHubConnection({
    auth: { kind: 'ambient' },
    transport: AUDIENCE_TRANSPORTS,
    nextRetryDelayMs: audienceRetryDelayMs,
  });
}
