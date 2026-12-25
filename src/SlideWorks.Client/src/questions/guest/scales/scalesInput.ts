import type { ScalesAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { ratedProgress } from '../texts';
import { ScalesBody } from './ScalesBody';

export const scalesInput: QuestionInput<ScalesAsk> = {
  Body: ScalesBody,
  start: (_ask, texts) => texts.map(() => null),
  ready: (_ask, texts, draft) => draft.length === texts.length && draft.every((v) => v !== null),
  progress: (t, _ask, texts, draft) =>
    ratedProgress(t, draft.filter((v) => v !== null).length, texts.length),
};
