import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { PointsSlots } from '../../../slides/slots/points';

// One valid points slide's slots, with every optional slot set.
export const SLOTS: PointsSlots = {
  question: 'Where should next quarter go?',
  options: ['Slow builds', 'Flaky tests', 'Manual releases'],
  voting: 'points',
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = [
  'question',
  'options',
] as const satisfies readonly RequiredKey<PointsSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<PointsSlots, typeof REQUIRED>>;
