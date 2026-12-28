// The timer layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// done takes instruction's place at zero.
export type TimerSlots = {
  headline: string;
  instruction?: string;
  done?: string;
};

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'headline',
  'instruction',
  'done',
] as const satisfies readonly (keyof TimerSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<TimerSlots, typeof KEYS>>;
