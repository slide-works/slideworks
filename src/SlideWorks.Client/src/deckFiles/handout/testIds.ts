// The places for hand-outs (C9): the card in the presenter window and the strip on the phone remote. Both are absent
// with nothing now or ahead. `file` is one file's row, now or ahead; the other ids are inside it.
export const HAND_OUT_CARD_TEST_IDS = {
  card: 'hand-out-card',
  file: 'hand-out-card-file',
  // "Hand out now", "Next slide" or "In 2 slides".
  when: 'hand-out-card-when',
  name: 'hand-out-card-name',
  note: 'hand-out-card-note',
  press: 'hand-out-card-press',
  // "✓ On the audience's phones".
  given: 'hand-out-card-given',
  // "Works once the session is live."
  notLive: 'hand-out-card-not-live',
  // "On paper.", for a presenters-only file.
  paper: 'hand-out-card-paper',
  // Why the press failed.
  message: 'hand-out-card-message',
} as const;

export const HAND_OUT_STRIP_TEST_IDS = {
  strip: 'hand-out-strip',
  // The button that folds and opens the strip.
  fold: 'hand-out-strip-fold',
  file: 'hand-out-strip-file',
  when: 'hand-out-strip-when',
  name: 'hand-out-strip-name',
  note: 'hand-out-strip-note',
  press: 'hand-out-strip-press',
  given: 'hand-out-strip-given',
  notLive: 'hand-out-strip-not-live',
  paper: 'hand-out-strip-paper',
  message: 'hand-out-strip-message',
} as const;
