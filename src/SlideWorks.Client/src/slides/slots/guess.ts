// The guess layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// The guess slide's slots: the question and the range of the guesses. The real number is never a slot.
export type GuessSlots = { question: string; lowest: number; highest: number };

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'question',
  'lowest',
  'highest',
] as const satisfies readonly (keyof GuessSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<GuessSlots, typeof KEYS>>;
