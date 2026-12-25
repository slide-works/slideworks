// The points layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// The 100 points slide's slots: the question, 2 to 8 options, and plain points (the default) or quadratic voting.
export type PointsSlots = { question: string; options: string[]; voting?: 'points' | 'quadratic' };

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'question',
  'options',
  'voting',
] as const satisfies readonly (keyof PointsSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<PointsSlots, typeof KEYS>>;
