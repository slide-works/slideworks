// SW-619's ids inside the phone remote's Ask the room sheet and quick poll strip. Their roots are
// QUICK_POLL_TEST_IDS.sheet and .strip; the strip's save form carries the panel's ids (QUICK_PANEL_TEST_IDS). The
// acceptance page objects mirror them: Pages/QuickPollSheet.cs and QuickPollStrip.cs.

export const ASK_SHEET_TEST_IDS = {
  cancel: 'quick-sheet-cancel',
  question: 'quick-sheet-question',
  error: 'quick-sheet-error',
} as const;

export const askTileTestId = (preset: string) => `quick-sheet-preset-${preset}`;

export const QUICK_STRIP_TEST_IDS = {
  // The strip's one line, "Quick poll open · 31 answers", which folds it
  fold: 'quick-strip-fold',
  // The leading result, and whether the room sees it
  result: 'quick-strip-result',
  // A word cloud's words or a short text's answers, each one, its Hide or Restore, and what shows while there is none
  entries: 'quick-strip-entries',
  entry: 'quick-strip-entry',
  entryToggle: 'quick-strip-entry-toggle',
  noEntries: 'quick-strip-no-entries',
  close: 'quick-strip-close',
  reveal: 'quick-strip-reveal',
  // "Make it small" or "Show it big"
  size: 'quick-strip-size',
  back: 'quick-strip-back',
  newRound: 'quick-strip-new-round',
  save: 'quick-strip-save',
  // "Saved for later", where Save as slide was
  saved: 'quick-strip-saved',
  saveError: 'quick-strip-save-error',
} as const;
