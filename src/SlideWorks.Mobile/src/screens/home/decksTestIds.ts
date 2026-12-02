// Test ids for the Your talks / Shared with you lists on Home. Specs assert these, never copy.
export const decksTestIds = {
  section: (key: 'mine' | 'shared') => `decks-section-${key}`,
  row: (deckId: string) => `decks-row-${deckId}`,
  loading: 'decks-loading',
  empty: 'decks-empty',
  failed: 'decks-failed',
  retry: 'decks-retry',
} as const;
