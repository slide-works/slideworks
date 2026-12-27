// The leaderboard and the final result on a guest's phone, mirrored by Pages/GuestQuizPlace.cs.
export const QUIZ_PLACE_TEST_IDS = {
  root: 'quiz-place',
  // "Leaderboard" or "Final result"
  kicker: 'quiz-place-kicker',
  name: 'quiz-place-name',
  // "4th"
  place: 'quiz-place-place',
  // "of 38 · 1,500 points"
  points: 'quiz-place-points',
  // "Up 14 since the last question"
  moved: 'quiz-place-moved',
  // "2 of 3 right", with the time in accuracy
  right: 'quiz-place-right',
  // The total time, on an accuracy leaderboard
  time: 'quiz-place-time',
  // "Nobody scored this time", in place of a place
  nobody: 'quiz-place-nobody',
  // "You won. Take a bow."
  won: 'quiz-place-won',
  // "Look up" and the line under it
  lookUp: 'quiz-place-look-up',
  revealing: 'quiz-place-revealing',
  // While the place hasn't arrived
  waiting: 'quiz-place-waiting',
  // "Change my name"
  change: 'quiz-place-change',
  announce: 'quiz-place-announce',
} as const;
