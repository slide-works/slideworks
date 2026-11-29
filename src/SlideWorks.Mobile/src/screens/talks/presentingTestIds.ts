// Test ids for the Presenting now section of the Talks screen. Specs assert these, never copy.
export const presentingTestIds = {
  section: 'presenting-section',
  empty: 'presenting-empty',
  row: (deckId: string) => `presenting-row-${deckId}`,
  rowSlide: (deckId: string) => `presenting-row-slide-${deckId}`,
  rowInControl: (deckId: string) => `presenting-row-in-control-${deckId}`,
  speechModelsRow: 'presenting-speech-models-row',
  scanButton: 'presenting-scan-button',
} as const;
