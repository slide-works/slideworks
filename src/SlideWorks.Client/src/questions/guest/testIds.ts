// The question card on a guest's phone (questions/guest), mirrored by Pages/GuestQuestionCard.cs. Each type's input has
// its own ids in its own folder.
export const QUESTION_CARD_TEST_IDS = {
  // What scrolls: the card and the privacy line under it
  scroll: 'question-card-scroll',
  card: 'question-card',
  kind: 'question-card-kind',
  // "Round 2", shown from round 2 on
  round: 'question-card-round',
  question: 'question-card-question',
  // "Private: <presenter> sees totals only"
  privacy: 'question-card-privacy',

  // What the card says under the input
  foot: 'question-foot',
  progress: 'question-foot-progress',
  send: 'question-foot-send',
  sending: 'question-foot-sending',
  // "You're offline. Your answer is saved on this phone and goes when you're back."
  queued: 'question-foot-queued',
  // "<presenter> changed the question. Send this answer again?"
  conflict: 'question-foot-conflict',
  sendIt: 'question-foot-send-it',
  clear: 'question-foot-clear',
  // Why a send failed
  failed: 'question-foot-failed',
  sendAgain: 'question-foot-send-again',
  sent: 'question-foot-sent',
  // "38 answers so far"
  answered: 'question-foot-answered',
  resultsLater: 'question-foot-results-later',
  change: 'question-foot-change',
  // "Question closed", with the count
  closed: 'question-foot-closed',
  // Why nothing was sent, on a closed question
  notSent: 'question-foot-not-sent',
  noAnswer: 'question-foot-no-answer',
  joinedLate: 'question-foot-joined-late',
  notOpen: 'question-foot-not-open',
  // Why the card can't read this guest's answer
  refused: 'question-foot-refused',
  // What a screen reader hears when the card's state changes
  announce: 'question-foot-announce',
} as const;
