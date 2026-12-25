// The test ids of the guess slide's body (SW-10, C7). Pages/GuessSlideBody.cs mirrors them; add one there and here
// together.
export const GUESS_SLIDE_TEST_IDS = {
  // "Guess on your phone, from 0 to 500", while there is nothing to draw.
  invite: 'guess-slide-invite',
  // "Middle guess: 156"
  middle: 'guess-slide-middle',
  // One for each bin somebody guessed in.
  bar: 'guess-slide-bar',
  // The line under the bars, and each number under it.
  axis: 'guess-slide-axis',
  tick: 'guess-slide-tick',
  // The line at the real number, and the number with its words, once the answer is shown.
  line: 'guess-slide-line',
  real: 'guess-slide-real',
} as const;
