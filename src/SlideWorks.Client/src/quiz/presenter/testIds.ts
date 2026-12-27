// data-testid values of the presenter's quiz panel and phone remote strip (SW-11 C13): the frame's own, shared by every
// stage. A stage's are in panel/testIds.ts and remote/testIds.ts. The acceptance page objects mirror them:
// Pages/QuizPanel.cs, QuizPanelPlaces.cs and QuizStrip.cs.

// The quiz panel in the presenter window (quiz/presenter/QuizPanel).
export const QUIZ_PANEL_TEST_IDS = {
  panel: 'quiz-panel',
  // "Quiz", "Waiting", "Get ready", "Open", "Closed", "Answer shown", "Leaderboard" or "Winners"
  state: 'quiz-panel-state',
  // "Speed · 20 s · 3 questions"
  settings: 'quiz-panel-settings',
  // Before there is a run.
  idle: 'quiz-panel-idle',
  // A refused call's message
  error: 'quiz-panel-error',
  // What each key does now: "P starts the clock · → moves on"
  keys: 'quiz-panel-keys',
  next: 'quiz-panel-next',
  start: 'quiz-panel-start',
  close: 'quiz-panel-close',
  time: 'quiz-panel-add-time',
  answer: 'quiz-panel-answer',
  replay: 'quiz-panel-replay',
  again: 'quiz-panel-again',
} as const;

// The quiz strip on the presenter's phone remote (quiz/presenter/QuizStrip).
export const QUIZ_STRIP_TEST_IDS = {
  strip: 'quiz-strip',
  // The folded line, which opens and folds the strip.
  fold: 'quiz-strip-fold',
  state: 'quiz-strip-state',
  idle: 'quiz-strip-idle',
  error: 'quiz-strip-error',
  next: 'quiz-strip-next',
  start: 'quiz-strip-start',
  close: 'quiz-strip-close',
  time: 'quiz-strip-add-time',
  answer: 'quiz-strip-answer',
  replay: 'quiz-strip-replay',
  again: 'quiz-strip-again',
} as const;

// The question before a replay or playing again (quiz/presenter/QuizConfirm), from either.
export const QUIZ_CONFIRM_TEST_IDS = {
  dialog: 'quiz-confirm',
  yes: 'quiz-confirm-yes',
  no: 'quiz-confirm-no',
} as const;
