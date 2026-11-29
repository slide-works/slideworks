import { api } from '../client';

// GET /api/presentations (screens/presentations.json): the decks being presented now.
export type LiveWindowRole = 'presenter' | 'audience' | 'phone';

export type LiveWindow = { role: LiveWindowRole; label: string };

export type LivePresentation = {
  deckId: string;
  title: string;
  slide: number;
  total: number;
  startedLabel: string;
  windows: LiveWindow[];
  // The display name of the phone in control, or null.
  inControl: string | null;
};

export type LivePresentationsView = { presentations: LivePresentation[] };

// Every live talk the signed-in person can present (owner or write access), newest first as the server orders them.
export function getLivePresentations(): Promise<LivePresentationsView> {
  return api.get<LivePresentationsView>('/api/presentations');
}
