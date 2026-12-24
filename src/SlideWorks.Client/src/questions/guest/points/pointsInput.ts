import type { PointsAsk } from '../../types';
import type { QuestionInput } from '../inputs';
// Aliased: by its own name it reads as a React hook.
import { allPointsUsed, pointsLeft, useAllPoints as allPointsNeeded } from '../texts';
import { BUDGET, spent } from './budget';
import { PointsBody } from './PointsBody';

export const pointsInput: QuestionInput<PointsAsk> = {
  Body: PointsBody,
  start: (_ask, texts) => texts.map(() => 0),
  ready: (ask, texts, draft) => {
    const used = spent(ask.voting, draft);
    const enough = ask.voting === 'quadratic' ? used > 0 && used <= BUDGET : used === BUDGET;
    return draft.length === texts.length && enough;
  },
  progress: (t, ask, _texts, draft) => {
    const used = spent(ask.voting, draft);
    if (ask.voting === 'quadratic') return pointsLeft(t, BUDGET - used);
    return used === BUDGET ? allPointsUsed(t) : allPointsNeeded(t);
  },
};
