import type { PinAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { dragPin, tapToPin } from '../texts';

// TODO: the picture and its two sliders replace this empty body.
export const pinInput: QuestionInput<PinAsk> = {
  Body: () => null,
  start: () => [null, null],
  ready: (_ask, _texts, draft) => draft.length === 2 && draft.every((v) => v !== null),
  progress: (t, _ask, _texts, draft) => (draft[0] == null ? tapToPin(t) : dragPin(t)),
};
