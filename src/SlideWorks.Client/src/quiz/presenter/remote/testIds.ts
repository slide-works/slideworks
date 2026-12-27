// data-testid values of the phone remote's stages (SW-11 C13), mirrored by Pages/QuizStrip.cs.
export const QUIZ_STRIP_STAGE_TEST_IDS = {
  ready: 'quiz-strip-ready',
  joined: 'quiz-strip-joined',
  namesToggle: 'quiz-strip-names',
  player: 'quiz-strip-player',
  remove: 'quiz-strip-remove',
  playersMore: 'quiz-strip-players-more',
  question: 'quiz-strip-question',
  // "31 of 39 answered"
  answered: 'quiz-strip-answered',
  // Once shown.
  correct: 'quiz-strip-correct',
  note: 'quiz-strip-note',
  summary: 'quiz-strip-summary',
  podiumRow: 'quiz-strip-podium-row',
  noThird: 'quiz-strip-no-third',
} as const;
