// Picking a name, and the notices about it, mirrored by Pages/GuestQuizName.cs.
export const QUIZ_NAME_TEST_IDS = {
  root: 'quiz-name',
  // "Quiz"
  kicker: 'quiz-name-kicker',
  // "Pick a name for the quiz"
  heading: 'quiz-name-heading',
  box: 'quiz-name-box',
  // "Everyone in the room can see it. …"
  hint: 'quiz-name-hint',
  suggest: 'quiz-name-suggest',
  // "Play as {name}"
  play: 'quiz-name-play',
  // Beside the box
  refusal: 'quiz-name-refusal',
  // What a screen reader hears
  announce: 'quiz-name-announce',
  // "You’re playing as", and the name drawn large
  playingAs: 'quiz-name-playing-as',
  named: 'quiz-name-named',
  // "The first question starts when {presenter} is ready."
  startsWhen: 'quiz-name-starts-when',
  // "Change my name"
  change: 'quiz-name-change',
  // Out of the name box, keeping the name
  back: 'quiz-name-back',

  // A notice that takes the whole card; data-notice is renamed or assigned
  notice: 'quiz-notice',
  // A notice as one line above the question
  noticeLine: 'quiz-notice-line',
  noticeText: 'quiz-notice-text',
  noticeName: 'quiz-notice-name',
  // "You joined during question {n}, …"
  noticeJoined: 'quiz-notice-joined',
  noticeChange: 'quiz-notice-change',
  // What a screen reader hears of a notice
  noticeAnnounce: 'quiz-notice-announce',
} as const;
