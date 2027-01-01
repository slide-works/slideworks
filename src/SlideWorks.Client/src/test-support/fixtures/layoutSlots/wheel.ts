import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { WheelSlots } from '../../../slides/slots/wheel';

// One valid wheel slide's slots, with every optional slot set.
export const SLOTS: WheelSlots = {
  headline: 'Who shares their check first?',
  entries: ['Sam Rivera', 'Alex Chen', 'Mira Okafor'],
  after: 'keep',
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = [
  'headline',
  'entries',
] as const satisfies readonly RequiredKey<WheelSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<WheelSlots, typeof REQUIRED>>;
