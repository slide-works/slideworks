import type { GuessAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { guessHint } from '../texts';

// TODO: the number field replaces this empty body.
export const guessInput: QuestionInput<GuessAsk> = {
  Body: () => null,
  start: () => [null],
  ready: (_ask, _texts, draft) => draft.length === 1 && draft[0] !== null,
  progress: (t, ask) => guessHint(t, ask.lowest, ask.highest),
};
