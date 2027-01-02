import { useRef, type ReactNode } from 'react';
import { getTalk } from '../api';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { TalkList, TalkQuestion, TalkView } from '../types';
import { useResultsRead } from '../useResultsRead';
import { CompareLegend } from './CompareLegend';
import { compareTalks, type Compared } from './compareTalks';

export type Comparison = {
  // Which bar is which talk, and what went wrong reading the other talk. The page places both under the selects.
  legend: ReactNode;
  problem: ReactNode;
  // What a card shows of the other talk, or the note for its pill.
  of: (question: TalkQuestion) => Compared;
};

// `talk` and `compare` are the ids useResultsAddress gives; `list` is null until it is read.
export function useCompare(
  deckId: string,
  list: TalkList | null,
  talk: string | null,
  compare: string | null,
): Comparison {
  const read = useResultsRead<TalkView>(`${deckId}/${compare ?? ''}`, () =>
    compare === null ? new Promise<never>(() => undefined) : getTalk(deckId, compare),
  );
  const legendRef = useRef<HTMLDivElement>(null);
  const startedOn = (id: string | null) => list?.talks.find((each) => each.id === id)?.startedOn;
  const mine = startedOn(talk);
  const theirs = startedOn(compare);
  const other = read.state === 'loaded' ? read.value : null;

  const retry = () => {
    // The button goes while it reads again; the focus must not go with it.
    legendRef.current?.focus();
    read.retry();
  };

  return {
    legend: mine !== undefined && theirs !== undefined && (
      <CompareLegend ref={legendRef} talk={mine} other={theirs} />
    ),
    problem: read.state === 'failed' && (
      <div
        data-testid={IDS.compareProblem}
        className="panel grid justify-items-start gap-3 px-4 py-3"
      >
        <p role="alert" className="text-meta font-semibold wrap-anywhere text-bad">
          {read.message}
        </p>
        <button type="button" data-testid={IDS.compareRetry} className="btn-ghost" onClick={retry}>
          Try again
        </button>
      </div>
    ),
    of: (question) =>
      other
        ? compareTalks(
            question,
            other.questions.find((each) => each.id === question.id),
            other.startedOn,
          )
        : {},
  };
}
