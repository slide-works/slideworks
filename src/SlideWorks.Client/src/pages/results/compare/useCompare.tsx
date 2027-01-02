import { useLayoutEffect, useRef, type ReactNode } from 'react';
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
  const retryRef = useRef<HTMLButtonElement>(null);
  const startedOn = (id: string | null) => list?.talks.find((each) => each.id === id)?.startedOn;
  const mine = startedOn(talk);
  const theirs = startedOn(compare);
  const other = read.state === 'loaded' ? read.value : null;

  // Where the focus is owed after Try again. The button goes while it reads again, so the focus goes to the legend once
  // that is back, and to the button should the read fail once more and take the legend away.
  const owed = useRef<'legend' | 'button' | null>(null);
  useLayoutEffect(() => {
    if (owed.current === 'legend') {
      legendRef.current?.focus();
      owed.current = 'button';
    } else if (owed.current === 'button' && read.state !== 'loading') {
      owed.current = null;
      // Only a focus that was dropped: the person may have gone elsewhere meanwhile.
      if (read.state === 'failed' && document.activeElement === document.body)
        retryRef.current?.focus();
    }
  });

  const retry = () => {
    owed.current = 'legend';
    read.retry();
  };

  return {
    // Not after a failed read: it would name a colour and a second round that aren't on the page.
    legend: read.state !== 'failed' && mine !== undefined && theirs !== undefined && (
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
        <button
          ref={retryRef}
          type="button"
          data-testid={IDS.compareRetry}
          className="btn-ghost"
          onClick={retry}
        >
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
