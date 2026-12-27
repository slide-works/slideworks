// data-testid values of the quiz slide (SW-11 C4, C12), mirrored by Pages/QuizSlide.cs and QuizSlidePlaces.cs. The
// ring is the poll's (time/testIds.ts).
export const QUIZ_SLIDE_TEST_IDS = {
  root: 'layout-quiz',
  // "example.org/join · 482 913", while live.
  join: 'quiz-join',
  kicker: 'quiz-kicker',
  headline: 'quiz-headline',
  // Start: "3 questions", "20 s for each one", the scoring rule, the names and "and 17 more".
  questionCount: 'quiz-question-count',
  limit: 'quiz-limit',
  scoring: 'quiz-scoring',
  wall: 'quiz-wall',
  wallName: 'quiz-wall-name',
  wallMore: 'quiz-wall-more',
  wallEmpty: 'quiz-wall-empty',
  // A question: its text, its tiles, "3, 2, 1" and the footer.
  question: 'quiz-question',
  tile: 'quiz-tile',
  getReady: 'quiz-get-ready',
  // "The question starts when Sam Rivera is ready"
  waiting: 'quiz-waiting',
  // "Get ready", "Open" or "Closed"
  status: 'quiz-status',
  answered: 'quiz-answered',
  // "The answer shows when Sam Rivera reveals it"
  locked: 'quiz-answer-locked',
  // "31 of 38 got it right"
  gotRight: 'quiz-got-right',
  // Leaderboard: the rows, the biggest climb and the footer.
  boardRow: 'quiz-board-row',
  boardPlace: 'quiz-board-place',
  boardName: 'quiz-board-name',
  boardPoints: 'quiz-board-points',
  climber: 'quiz-board-climber',
  climberMoved: 'quiz-board-climber-moved',
  ownPlace: 'quiz-own-place',
  // Winners: the three blocks, what stands on one, "and 2 more" and "Nobody scored this time".
  podiumBlock: 'quiz-podium-block',
  podiumName: 'quiz-podium-name',
  podiumPoints: 'quiz-podium-points',
  podiumMore: 'quiz-podium-more',
  nobodyScored: 'quiz-nobody-scored',
  // "38 ready", "38 playing", "38 played" in the footer.
  people: 'quiz-people',
} as const;

// A tile's count and its "Correct" mark, by 0-based position.
export const quizTileCountTestId = (position: number) => `quiz-tile-count-${position}`;
export const quizTileCorrectTestId = (position: number) => `quiz-tile-correct-${position}`;
