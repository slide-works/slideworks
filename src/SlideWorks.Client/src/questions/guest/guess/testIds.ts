// The input of a guess on a guest's phone, mirrored by Pages/GuestGuessInput.cs.
export const GUESS_INPUT_TEST_IDS = {
  input: 'guess-input',
  // The number's text field
  field: 'guess-input-field',
  // The range under the field, which is the error when what is typed can't be sent
  range: 'guess-input-range',
  // What a screen reader is told: it holds the number and the sentence once they are shown
  status: 'guess-input-status',
  // Once the real number is shown: the number, and the sentence about the guest's own guess
  answer: 'guess-input-answer',
  said: 'guess-input-said',
} as const;
