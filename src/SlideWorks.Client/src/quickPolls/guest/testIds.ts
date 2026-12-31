// The quick poll's card on a guest's phone (quickPolls/guest), mirrored by Pages/GuestQuickCard.cs. Per-option ids take
// the option's 0-based position, the same index as `picks`; a star's id takes its value.
export const QUICK_CARD_TEST_IDS = {
  // The root of each body, one of them on screen
  choice: 'quick-card-choice',
  rating: 'quick-card-rating',
  number: 'quick-card-number',
  // Or a word cloud's or short text's root
  cloud: 'quick-card-cloud',
  text: 'quick-card-text',
  // What this phone has stored and what the room has, and each word or answer in them
  mine: 'quick-card-mine',
  mineEntry: 'quick-card-mine-entry',
  room: 'quick-card-room',
  roomEntry: 'quick-card-room-entry',

  // "Quick poll · Pick one"
  kind: 'quick-card-kind',
  // "Round 2", shown from round 2 on
  round: 'quick-card-round',
  question: 'quick-card-question',
  // The answer buttons or the stars, as one group
  options: 'quick-card-options',
  // "Low" and "High" at the ends of the stars
  ends: 'quick-card-ends',
  // The number's field, and the range or error under it
  input: 'quick-card-input',
  range: 'quick-card-range',
  send: 'quick-card-send',
  // "Change my answer"
  change: 'quick-card-change',
  sending: 'quick-card-sending',
  // "Answer sent"
  sent: 'quick-card-sent',
  // What the room has: the average of the stars, or the middle number
  results: 'quick-card-results',
  // "34 answers so far", or "Final: 34 answers"
  answered: 'quick-card-answered',
  // "Open" or "Closed"
  state: 'quick-card-state',
  // Offline with an answer waiting
  queued: 'quick-card-queued',
  // Sent from another screen: send this one or clear it
  conflict: 'quick-card-conflict',
  sendIt: 'quick-card-send-it',
  clear: 'quick-card-clear',
  // Why a send or a read failed
  failed: 'quick-card-failed',
  sendAgain: 'quick-card-send-again',
  // Closed without an answer from this phone
  noAnswer: 'quick-card-no-answer',
  joinedLate: 'quick-card-joined-late',
  // "No name is attached"
  privacy: 'quick-card-privacy',
} as const;

// One choice to tap, its percentage and the guest's own mark, each present only when shown.
export const quickOptionTestId = (position: number) => `quick-card-option-${position}`;
export const quickPercentTestId = (position: number) => `quick-card-percent-${position}`;
export const quickYouTestId = (position: number) => `quick-card-you-${position}`;
// One star, by its value (1 to 5).
export const quickStarTestId = (value: number) => `quick-card-star-${value}`;
