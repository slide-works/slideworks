import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { TimerSlots } from '../../../slides/slots/timer';

// One valid timer slide's slots, with every optional slot set.
export const SLOTS: TimerSlots = {
  headline: 'Group work',
  instruction: 'Pairs. One keyboard. Score your partner’s guardrail.',
  done: 'Stop typing and swap seats.',
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = ['headline'] as const satisfies readonly RequiredKey<TimerSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<TimerSlots, typeof REQUIRED>>;
