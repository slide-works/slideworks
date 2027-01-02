import type { ReactNode } from 'react';
import type { Other, TalkList, TalkQuestion } from '../types';

export type Comparison = {
  // Which bar is which talk, and what went wrong reading the other talk. The page places both under the selects.
  legend: ReactNode;
  problem: ReactNode;
  // What a card shows of the other talk, or the note for its pill.
  of: (question: TalkQuestion) => { other?: Other; note?: string };
};

// `talk` and `compare` are the ids useResultsAddress gives; `list` is null until it is read.
export function useCompare(
  deckId: string,
  list: TalkList | null,
  talk: string | null,
  compare: string | null,
): Comparison {
  // TODO: compares nothing until the other talk is read and matched here.
  void [deckId, list, talk, compare];
  return { legend: null, problem: null, of: () => ({}) };
}
