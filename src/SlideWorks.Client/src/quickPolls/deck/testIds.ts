// SW-619: the deck page's "Quick polls from your last talk" card. Its page object is
// SlideWorks.AcceptanceTests/Pages/QuickPollsCard.cs; add an id there and here together.
export const QUICK_DECK_TEST_IDS = {
  card: 'quick-polls-card',
  played: 'quick-polls-played',
  none: 'quick-polls-none',
  loadError: 'quick-polls-load-error',
  retry: 'quick-polls-retry',
  row: 'quick-polls-row',
  question: 'quick-polls-question',
  details: 'quick-polls-details',
  save: 'quick-polls-save',
  saved: 'quick-polls-saved',
  form: 'quick-polls-form',
  input: 'quick-polls-input',
  blank: 'quick-polls-blank',
  confirm: 'quick-polls-confirm',
  cancel: 'quick-polls-cancel',
  saveError: 'quick-polls-save-error',
} as const;
