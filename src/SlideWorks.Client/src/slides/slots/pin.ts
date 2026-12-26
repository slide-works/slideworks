// The pin layout's slots (K5). Field names are frozen; the server sets the limits.
import type { ImageRef } from './blocks';
import type { AssertTrue, ListsEveryKey } from './keyChecks';

// The pin slide's slots: the question and the picture people put their pin on.
export type PinSlots = { question: string; image: ImageRef };

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = ['question', 'image'] as const satisfies readonly (keyof PinSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<PinSlots, typeof KEYS>>;
