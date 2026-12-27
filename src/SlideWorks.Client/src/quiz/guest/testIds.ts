// The quiz card's frame on a guest's phone, mirrored by Pages/GuestQuizCard.cs. Each part has its own ids in its folder.
export const QUIZ_CARD_TEST_IDS = {
  // What scrolls
  scroll: 'quiz-card-scroll',
  // The white card; data-row says which row of the table it is on
  card: 'quiz-card',
  // "Quiz", while the first read is out
  loading: 'quiz-card-loading',
  // Why the card can't read this guest's part
  refused: 'quiz-card-refused',
} as const;
