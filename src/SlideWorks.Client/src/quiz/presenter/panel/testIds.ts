// data-testid values of the panel's stages (SW-11 C13), mirrored by Pages/QuizPanel.cs and QuizPanelPlaces.cs.
export const QUIZ_PANEL_STAGE_TEST_IDS = {
  // Start: "38 ready of 41 joined", the names, each with its ✕.
  ready: 'quiz-panel-ready',
  joined: 'quiz-panel-joined',
  // "Names (38)", which opens the list on every step but start.
  namesToggle: 'quiz-panel-names',
  player: 'quiz-panel-player',
  remove: 'quiz-panel-remove',
  // "and 12 more" under a list cut at 200.
  playersMore: 'quiz-panel-players-more',
  // A question: its text, "31 answers of 38 playing", a bar per option and what the room sees.
  question: 'quiz-panel-question',
  answered: 'quiz-panel-answered',
  playing: 'quiz-panel-playing',
  note: 'quiz-panel-note',
  // Leaderboard and winners: the sentence about the lead, and each place.
  summary: 'quiz-panel-summary',
  podiumRow: 'quiz-panel-podium-row',
  // "Only 2 played, so there is no third place."
  noThird: 'quiz-panel-no-third',
  // "Who picked what", after the last reveal.
  results: 'quiz-panel-results',
} as const;

// An option's row, its count and its "(correct)" mark, by 0-based position.
export const quizPanelRowTestId = (position: number) => `quiz-panel-row-${position}`;
export const quizPanelCountTestId = (position: number) => `quiz-panel-count-${position}`;
export const quizPanelCorrectTestId = (position: number) => `quiz-panel-correct-${position}`;
