// The question slide's test ids (SW-10, C7). Pages/QuestionSlide.cs mirrors them; add one there and here together.
// Per-row ids take the text's 0-based written position, which stays with the row when it moves.
export const QUESTION_SLIDE_TEST_IDS = {
  // A display: contents wrapper inside the layout's root (layout-<type>).
  slide: 'question-slide',
  // The join pill, while the deck is live.
  join: 'question-slide-join',
  // "Scales · 1 to 5"
  kicker: 'question-slide-kicker',
  question: 'question-slide-question',
  rows: 'question-slide-rows',
  // The rows and what the body draws under them.
  block: 'question-slide-block',
  // "Not open yet", "Open" or "Closed"
  state: 'question-slide-state',
  // "38 answers"
  answered: 'question-slide-answered',
  // "Results show when the question closes"
  hiddenNote: 'question-slide-hidden-note',
  // What the numbers are: "Average points per person", "Total votes", a settled tie.
  note: 'question-slide-note',
  // "Round 2"
  round: 'question-slide-round',
} as const;

export const questionRowTestId = (position: number) => `question-slide-row-${position}`;
export const questionPlaceTestId = (position: number) => `question-slide-place-${position}`;
export const questionTrackTestId = (position: number) => `question-slide-track-${position}`;
export const questionBarTestId = (position: number) => `question-slide-bar-${position}`;
export const questionValueTestId = (position: number) => `question-slide-value-${position}`;
