// SW-619's ids inside the presenter window's Ask the room menu and quick poll panel. Their roots are
// QUICK_POLL_TEST_IDS.menu and .panel. The acceptance page objects mirror them: Pages/QuickPollMenu.cs and
// QuickPollPanel.cs.

export const ASK_MENU_TEST_IDS = {
  // The list 1 to 8 pick from, where focus starts and Enter in a field returns it
  presets: 'quick-ask-presets',
  question: 'quick-ask-question',
  lowest: 'quick-ask-lowest',
  highest: 'quick-ask-highest',
  // "Hide results until I close it"
  hide: 'quick-ask-hide',
  // Why that is not for Word cloud and Short text
  hideOff: 'quick-ask-hide-off',
  error: 'quick-ask-error',
  // "Use whole numbers, 0 or more."
  notWhole: 'quick-ask-not-whole',
  // On a tablet only: the sheet has no Esc to reach for
  close: 'quick-ask-close',
} as const;

export const askPresetTestId = (preset: string) => `quick-ask-preset-${preset}`;
// An A to D text field, by position from 0.
export const askOptionTestId = (position: number) => `quick-ask-option-${position}`;

export const QUICK_PANEL_TEST_IDS = {
  // "Open" or "Closed"
  state: 'quick-panel-state',
  askedOn: 'quick-panel-asked-on',
  preset: 'quick-panel-preset',
  question: 'quick-panel-question',
  answered: 'quick-panel-answered',
  // "93% of 41 here now"
  rate: 'quick-panel-rate',
  // "Average 3.7 of 5" or "Middle answer 38", in place of the bars
  value: 'quick-panel-value',
  // A word cloud's words or a short text's answers, each one, its Hide or Restore, and what shows while there is none
  entries: 'quick-panel-entries',
  entry: 'quick-panel-entry',
  entryToggle: 'quick-panel-entry-toggle',
  noEntries: 'quick-panel-no-entries',
  room: 'quick-panel-room',
  // A failed call's message
  error: 'quick-panel-error',
  close: 'quick-panel-close',
  reveal: 'quick-panel-reveal',
  // "Make it small" or "Show it big"
  size: 'quick-panel-size',
  back: 'quick-panel-back',
  newRound: 'quick-panel-new-round',
  save: 'quick-panel-save',
  saveQuestion: 'quick-panel-save-question',
  // A question of spaces only
  saveBlank: 'quick-panel-save-blank',
  saveConfirm: 'quick-panel-save-confirm',
  saveCancel: 'quick-panel-save-cancel',
} as const;
