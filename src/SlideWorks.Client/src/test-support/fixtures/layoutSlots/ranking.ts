import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { RankingSlots } from '../../../slides/slots/ranking';

// One valid ranking slide's slots, with every optional slot set.
export const SLOTS: RankingSlots = {
  question: 'What should we fix first?',
  items: ['Slow builds', 'Flaky tests', 'Manual releases', 'Old docs'],
  find: 'order',
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = [
  'question',
  'items',
] as const satisfies readonly RequiredKey<RankingSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<RankingSlots, typeof REQUIRED>>;
