// Test ids for the Presenting now section and the Speech models row on Home. Specs assert these, never copy.
export const presentingTestIds = {
  section: 'presenting-section',
  empty: 'presenting-empty',
  row: (deckId: string) => `presenting-row-${deckId}`,
  rowTitle: (deckId: string) => `presenting-row-title-${deckId}`,
  rowSlide: (deckId: string) => `presenting-row-slide-${deckId}`,
  rowInControl: (deckId: string) => `presenting-row-in-control-${deckId}`,
  rowLive: (deckId: string) => `presenting-row-live-${deckId}`,
  speechModelsRow: 'presenting-speech-models-row',
} as const;
