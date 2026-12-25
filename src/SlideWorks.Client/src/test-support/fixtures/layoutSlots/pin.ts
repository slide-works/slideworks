import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { PinSlots } from '../../../slides/slots/pin';
import { SAMPLE_IMAGE_ID } from './sampleImage';

// One valid pin slide's slots.
export const SLOTS: PinSlots = {
  question: 'Where do you lose the most time?',
  image: { image: SAMPLE_IMAGE_ID, alt: 'A story map' },
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = ['question', 'image'] as const satisfies readonly RequiredKey<PinSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<PinSlots, typeof REQUIRED>>;
