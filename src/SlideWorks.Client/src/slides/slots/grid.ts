// The grid layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// The 2x2 grid slide's slots: the question, 1 to 8 ideas, and the labels of the two ends of each axis, low end first.
export type GridSlots = {
  question: string;
  items: string[];
  x: [string, string];
  y: [string, string];
};

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = ['question', 'items', 'x', 'y'] as const satisfies readonly (keyof GridSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<GridSlots, typeof KEYS>>;
