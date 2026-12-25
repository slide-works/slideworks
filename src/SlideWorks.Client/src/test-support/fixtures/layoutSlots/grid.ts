import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { GridSlots } from '../../../slides/slots/grid';

// One valid grid slide's slots.
export const SLOTS: GridSlots = {
  question: 'Where should each idea go?',
  items: ['Faster builds', 'Smaller changes', 'A shared story map'],
  x: ['Low effort', 'High effort'],
  y: ['Low value', 'High value'],
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = [
  'question',
  'items',
  'x',
  'y',
] as const satisfies readonly RequiredKey<GridSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<GridSlots, typeof REQUIRED>>;
