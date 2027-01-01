// The wheel layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// after says what happens to an entry once it is picked; left out, it is 'remove'.
export type WheelSlots = {
  headline: string;
  entries: string[];
  after?: 'remove' | 'keep';
};

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'headline',
  'entries',
  'after',
] as const satisfies readonly (keyof WheelSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<WheelSlots, typeof KEYS>>;
