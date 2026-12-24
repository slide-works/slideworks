// The ranking layout's slots (K5). Field names are frozen; the server sets the limits.
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// The ranking slide's slots: the question, 3 to 8 items, and whether to show the order (the default) or find one winner.
export type RankingSlots = { question: string; items: string[]; find?: 'order' | 'winner' };

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'question',
  'items',
  'find',
] as const satisfies readonly (keyof RankingSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<RankingSlots, typeof KEYS>>;
