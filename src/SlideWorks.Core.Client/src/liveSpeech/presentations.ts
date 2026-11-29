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

// TODO: GET /api/presentations through the core's api, for Presenting now to read.
export function getLivePresentations(): Promise<LivePresentationsView> {
  return Promise.reject(new Error('Not built yet'));
}
