import type { PointsAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import type { QuestionDraft } from '../questionAnswerSession';
// Aliased: by its own name it reads as a React hook.
import { allPointsUsed, pointsLeft, useAllPoints as allPointsNeeded } from '../texts';
import { PointsBody } from './PointsBody';

// What the draft spends: the points themselves, or in quadratic voting each option's votes squared.
const spent = (ask: PointsAsk, draft: QuestionDraft) =>
  draft.reduce<number>((sum, v) => sum + (ask.voting === 'quadratic' ? v! * v! : v!), 0);

export const pointsInput: QuestionInput<PointsAsk> = {
  Body: PointsBody,
  start: (_ask, texts) => texts.map(() => 0),
  ready: (ask, texts, draft) => {
    const used = spent(ask, draft);
    const enough = ask.voting === 'quadratic' ? used > 0 && used <= 100 : used === 100;
    return draft.length === texts.length && enough;
  },
  progress: (t, ask, _texts, draft) => {
    if (ask.voting === 'quadratic') return pointsLeft(t, 100 - spent(ask, draft));
    return spent(ask, draft) === 100 ? allPointsUsed(t) : allPointsNeeded(t);
  },
};
