import type { PinAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { PinBody } from './PinBody';

export const pinInput: QuestionInput<PinAsk> = {
  Body: PinBody,
  start: () => [null, null],
  ready: (_ask, _texts, draft) => draft.length === 2 && draft.every((v) => v !== null),
  // What to do next stands by the picture, not under the sliders, so the card's line has nothing to add.
  progress: () => '',
};
