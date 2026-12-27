import type { RoomPodium } from '../../slides/roomQuiz';

// The leaderboard's and winners' words for the panel and the phone remote. The presenter's words are English only, and
// where the big screen says the same thing they are its words.

// The most a question is worth (the start screen's rule).
const POINTS = 1000;

export const NOBODY_SCORED = 'Nobody scored this time';

export const wholeNumber = (value: number) => value.toLocaleString('en-US');

// What is left after a leaderboard. The last question has none, so there is always one.
export function questionsLeft(left: number): string {
  return left === 1
    ? `One question left, worth up to ${wholeNumber(POINTS)}.`
    : `${wholeNumber(left)} questions left, worth up to ${wholeNumber(POINTS)} each.`;
}

// The line over the places when first place is shared, or null. `sharedFirst` is 0 until a phone may know it.
export function sharedFirstWords({ rows, sharedFirst }: RoomPodium): string | null {
  if (sharedFirst >= 3) return `${wholeNumber(sharedFirst)} people share first place`;
  const [first, second] = rows;
  // Each name keeps its own direction, as on the big screen.
  return sharedFirst === 2 && first && second
    ? `\u2068${first.name}\u2069 and \u2068${second.name}\u2069 win`
    : null;
}

export const noThirdPlace = (played: number) =>
  `Only ${wholeNumber(played)} played, so there is no third place.`;
