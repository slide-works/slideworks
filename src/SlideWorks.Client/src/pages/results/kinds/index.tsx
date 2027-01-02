import type { ComponentType } from 'react';
import type { AnswerKind, KindProps } from '../types';
import { Choices } from './Choices';
import { Scales } from './Scales';
import { Ranking } from './Ranking';
import { Points } from './Points';
import { Words } from './Words';
import { Texts } from './Texts';
import { Questions } from './Questions';
import { Quiz } from './Quiz';
import { Guess } from './Guess';
import { Grid } from './Grid';
import { Pin } from './Pin';

export type { KindProps } from '../types';

const KINDS: { [K in AnswerKind]: ComponentType<KindProps<K>> } = {
  choices: Choices,
  scales: Scales,
  ranking: Ranking,
  points: Points,
  words: Words,
  texts: Texts,
  questions: Questions,
  quiz: Quiz,
  guess: Guess,
  grid: Grid,
  pin: Pin,
};

// A round's answers, drawn by the component of their kind.
export function KindBody(props: KindProps<AnswerKind>) {
  // The map above pairs each kind with its component; TypeScript can't follow that through an index.
  const Kind = KINDS[props.answers.kind] as ComponentType<KindProps<AnswerKind>>;
  return <Kind {...props} />;
}
