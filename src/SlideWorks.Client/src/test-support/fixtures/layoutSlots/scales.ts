import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { ScalesSlots } from '../../../slides/slots/scales';

// One valid scales slide's slots, with every optional slot set.
export const SLOTS: ScalesSlots = {
  question: 'How true is this of your team?',
  statements: ['We know who our users are', 'We can ship without permission'],
  min: 1,
  max: 5,
  minLabel: 'Not at all',
  maxLabel: 'Completely',
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = [
  'question',
  'statements',
] as const satisfies readonly RequiredKey<ScalesSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<ScalesSlots, typeof REQUIRED>>;
