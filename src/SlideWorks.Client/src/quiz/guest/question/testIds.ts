// A quiz question on a guest's phone, from waiting to the shown answer, mirrored by Pages/GuestQuizQuestion.cs. The
// clock is CardClock's, with its ids in time/testIds.ts.
export const QUIZ_QUESTION_TEST_IDS = {
  root: 'quiz-question',
  // "Quiz · Pick one"
  kicker: 'quiz-question-kicker',
  heading: 'quiz-question-heading',
  // "{presenter} will start the clock."
  willStart: 'quiz-question-will-start',
  // 3, 2, 1
  count: 'quiz-question-count',
  getReady: 'quiz-question-get-ready',
  // "Change my name", on a waiting question
  change: 'quiz-question-change',
  answers: 'quiz-question-answers',
  // An answer by its 0-based position
  answer: (position: number) => `quiz-question-answer-${position}`,
  // The tags on an answer
  you: 'quiz-question-you',
  correct: 'quiz-question-correct',
  foot: 'quiz-question-foot',
  // The arrow on the foot's top edge while the last answer is under it
  more: 'quiz-question-more',
  // "Your first tap counts. …"
  firstTap: 'quiz-question-first-tap',
  sending: 'quiz-question-sending',
  // "✓ Answer sent" and "after {t} s"
  sent: 'quiz-question-sent',
  after: 'quiz-question-after',
  offline: 'quiz-question-offline',
  // "That didn’t send. Tap again.", or why it was refused
  failed: 'quiz-question-failed',
  // "Question closed. …"
  closed: 'quiz-question-closed',
  late: 'quiz-question-late',
  // "You got it. …", "Not this time. …" or "No answer, so no points. …"
  verdict: 'quiz-question-verdict',
  announce: 'quiz-question-announce',
} as const;
