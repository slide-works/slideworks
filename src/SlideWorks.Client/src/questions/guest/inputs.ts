// What each question type gives the guest's card (C8), one folder per type: the input's body, its empty draft, whether
// the draft can be sent and the line of progress above Send. And the card's own words that differ by type.
import type { FC } from 'react';
import type { TFunction } from '@slideworks/core/i18n';
import type { QuestionAsk, QuestionRoom } from '../types';
import { gridInput } from './grid/gridInput';
import { guessInput } from './guess/guessInput';
import { pinInput } from './pin/pinInput';
import { pointsInput } from './points/pointsInput';
import { rankingInput } from './ranking/rankingInput';
import type { QuestionDraft } from './questionAnswerSession';
import { scalesInput } from './scales/scalesInput';
import {
  findWinnerKicker,
  gridKicker,
  guessKicker,
  pinKicker,
  pointsKicker,
  quadraticKicker,
  rankingKicker,
  scalesKicker,
  unfinished,
  unusedPoints,
} from './texts';

// Once the guess is shown: how many others answered, and how many of them were further off (C6).
export type GuessStanding = { others: number; further: number };

export type QuestionBodyProps<A extends QuestionAsk = QuestionAsk> = {
  ask: A;
  // The statements, items or options, in written order and the reader's language.
  texts: readonly string[];
  // What to show as filled in. The body keeps no copy of it.
  draft: QuestionDraft;
  onChange(draft: QuestionDraft): void;
  // Nothing can be changed: draw the draft and take no input. Mark controls aria-disabled, never `disabled`, which
  // would drop the focus.
  locked: boolean;
  // Locked, and the draft is the answer that counts.
  sent: boolean;
  // One number per text, once this guest's answer is counted and they may see results. Else null.
  room: QuestionRoom | null;
  // A guess's real number once it is shown, else null.
  answer: number | null;
  // Where this guest's guess stands, else null.
  guess: GuessStanding | null;
};

export type QuestionInput<A extends QuestionAsk = QuestionAsk> = {
  Body: FC<QuestionBodyProps<A>>;
  start(ask: A, texts: readonly string[]): QuestionDraft;
  ready(ask: A, texts: readonly string[], draft: QuestionDraft): boolean;
  progress(t: TFunction, ask: A, texts: readonly string[], draft: QuestionDraft): string;
};

type Ask<K extends QuestionAsk['type']> = Extract<QuestionAsk, { type: K }>;

const INPUTS: { [K in QuestionAsk['type']]: QuestionInput<Ask<K>> } = {
  scales: scalesInput,
  ranking: rankingInput,
  points: pointsInput,
  grid: gridInput,
  guess: guessInput,
  pin: pinInput,
};

type CardWords<A extends QuestionAsk> = {
  kicker(t: TFunction, ask: A): string;
  // Why nothing was sent, when the question closed on a half-filled draft.
  partDone(t: TFunction): string;
};

const WORDS: { [K in QuestionAsk['type']]: CardWords<Ask<K>> } = {
  scales: { kicker: (t, ask) => scalesKicker(t, ask.min, ask.max), partDone: unfinished },
  ranking: {
    kicker: (t, ask) => (ask.find === 'winner' ? findWinnerKicker(t) : rankingKicker(t)),
    partDone: unfinished,
  },
  points: {
    kicker: (t, ask) => (ask.voting === 'quadratic' ? quadraticKicker(t) : pointsKicker(t)),
    partDone: unusedPoints,
  },
  grid: { kicker: gridKicker, partDone: unfinished },
  guess: { kicker: guessKicker, partDone: unfinished },
  pin: { kicker: pinKicker, partDone: unfinished },
};

// The one place an ask's type picks its entry: each takes only its own ask, which the lookup by ask.type ensures.
export const questionInput = (ask: QuestionAsk) => INPUTS[ask.type] as unknown as QuestionInput;

export const questionWords = (ask: QuestionAsk) =>
  WORDS[ask.type] as unknown as CardWords<QuestionAsk>;
