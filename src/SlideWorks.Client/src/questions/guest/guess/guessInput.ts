import type { GuessAsk } from '../../types';
import type { QuestionInput } from '../inputs';
import { GuessBody } from './GuessBody';

export const guessInput: QuestionInput<GuessAsk> = {
  Body: GuessBody,
  start: () => [null],
  ready: (_ask, _texts, draft) => draft.length === 1 && draft[0] !== null,
  // The range is under the field, where it can turn into the field's error.
  progress: () => '',
};
