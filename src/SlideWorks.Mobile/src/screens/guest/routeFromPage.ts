import { parseFromPage, type GuestPageLayout } from '@slideworks/core/liveSpeech/guestBridge';
import type { HubFromPage } from '../../guest/hubRelay';
import type { ListenTap } from '../../listen/pageInbox';

// The listen messages that tell the app about the page: it is joined, or its language changed (C7).
export type PageLanguage =
  | { type: 'guestReady'; code: string; language: string | null; showsListen: boolean }
  | { type: 'language'; language: string | null; showsListen: boolean };

export type PageRoutes = {
  layout(message: { type: 'guestLayout'; layout: GuestPageLayout }): void;
  language(message: PageLanguage): void;
  tap(message: ListenTap): void;
  relay(message: HubFromPage): void;
};

// Sends each message the WebView posts where it belongs: listen messages to the listening controller, hub messages to
// the relay. Anything else is ignored. Answers whether the message was one of ours.
export function routeFromPage(data: unknown, routes: PageRoutes): boolean {
  const message = parseFromPage(data);
  if (message === null) return false;
  switch (message.type) {
    case 'guestReady':
    case 'language':
      routes.language(message);
      return true;
    case 'guestLayout':
      routes.layout(message);
      return true;
    case 'listenTapped':
    case 'stopTapped':
      routes.tap(message);
      return true;
    default:
      routes.relay(message);
      return true;
  }
}
