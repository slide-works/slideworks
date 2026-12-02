// The deck page's "Subtitle corrections" card (SW-1149 C3). Per-row ids take the row's number, 1-based.
export const SUBTITLE_CORRECTIONS_TEST_IDS = {
  card: 'subtitle-corrections',
  // "Subtitle corrections"
  title: 'subtitle-corrections-title',
  // The list of rows
  rows: 'subtitle-corrections-rows',
  row: (n: number) => `subtitle-correction-${n}`,
  heard: (n: number) => `subtitle-correction-heard-${n}`,
  meant: (n: number) => `subtitle-correction-meant-${n}`,
  remove: (n: number) => `subtitle-correction-remove-${n}`,
  // "Add correction"
  add: 'subtitle-corrections-add',
  // One chip per suggestion
  suggestion: 'subtitle-corrections-suggestion',
  save: 'subtitle-corrections-save',
  // "Saved"
  saved: 'subtitle-corrections-saved',
  // The refusal or failure text of a save, or of the first read
  message: 'subtitle-corrections-message',
} as const;
