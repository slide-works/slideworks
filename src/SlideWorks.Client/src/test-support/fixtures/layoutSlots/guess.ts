import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { GuessSlots } from '../../../slides/slots/guess';

// One valid guess slide's slots.
export const SLOTS: GuessSlots = {
  question: 'How many changes did we ship last month?',
  lowest: 0,
  highest: 200,
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = [
  'question',
  'lowest',
  'highest',
] as const satisfies readonly RequiredKey<GuessSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<GuessSlots, typeof REQUIRED>>;
