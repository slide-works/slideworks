// The scales layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// The scales slide's slots: the question, 1 to 8 statements, and the scale they are rated on. min is 0 or 1 (default 1),
// max is up to 10 (default 5), and the labels name the two ends.
export type ScalesSlots = {
  question: string;
  statements: string[];
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
};

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'question',
  'statements',
  'min',
  'max',
  'minLabel',
  'maxLabel',
] as const satisfies readonly (keyof ScalesSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<ScalesSlots, typeof KEYS>>;
