import type { RankingAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { rankedProgress, tapFirstChoice } from '../texts';
import { RankingBody } from './RankingBody';

export const rankingInput: QuestionInput<RankingAsk> = {
  Body: RankingBody,
  start: () => [],
  ready: (_ask, texts, draft) => draft.length === texts.length,
  progress: (t, _ask, texts, draft) =>
    draft.length === 0 ? tapFirstChoice(t) : rankedProgress(t, draft.length, texts.length),
};
