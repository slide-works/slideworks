import type { GridAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { placedProgress } from '../texts';
import { GridBody } from './GridBody';
import { placeOf } from './places';

export const gridInput: QuestionInput<GridAsk> = {
  Body: GridBody,
  // x and y of each idea.
  start: (_ask, texts) => texts.flatMap(() => [null, null]),
  ready: (_ask, texts, draft) =>
    draft.length === texts.length * 2 && draft.every((v) => v !== null),
  progress: (t, _ask, texts, draft) =>
    placedProgress(t, texts.filter((_, i) => placeOf(draft, i) !== null).length, texts.length),
};
