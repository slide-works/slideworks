import type { GridAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { placedProgress } from '../texts';

// TODO: the pad and its two sliders replace this empty body.
export const gridInput: QuestionInput<GridAsk> = {
  Body: () => null,
  // x and y of each idea.
  start: (_ask, texts) => texts.flatMap(() => [null, null]),
  ready: (_ask, texts, draft) =>
    draft.length === texts.length * 2 && draft.every((v) => v !== null),
  progress: (t, _ask, texts, draft) =>
    placedProgress(
      t,
      texts.filter((_, i) => draft[2 * i] != null && draft[2 * i + 1] != null).length,
      texts.length,
    ),
};
