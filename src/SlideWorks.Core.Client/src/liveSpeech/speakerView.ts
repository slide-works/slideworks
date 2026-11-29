import { api } from '../client';

// The speaker slide view (L7; samples screens/speaker-view-token.json and speaker-view-messages.json).
export type SpeakerViewToken = { url: string; expiresInSeconds: number };

// Messages to the page (window.postMessage JSON strings) and from it (ReactNativeWebView.postMessage).
export type ToPageMessage =
  { type: 'show'; slide: number; step: number; black: boolean } | { type: 'reload' };

export type FromPageMessage =
  | { type: 'ready'; slides: number }
  | { type: 'shown'; slide: number; step: number }
  | { type: 'expired' };

export function getSpeakerView(deckId: string): Promise<SpeakerViewToken> {
  return api.post<SpeakerViewToken>(`/api/decks/${encodeURIComponent(deckId)}/speaker-view`, {});
}

// The message names both sides share (L13; sample speaker-view-messages.json).
export const SPEAKER_VIEW_MESSAGES = {
  toPage: ['show', 'reload'],
  fromPage: ['ready', 'shown', 'expired'],
} as const;
