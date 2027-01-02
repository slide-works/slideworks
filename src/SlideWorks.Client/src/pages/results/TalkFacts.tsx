import type { ReactNode } from 'react';
import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkView } from './types';

function Fact({ id, value, children }: { id: string; value: ReactNode; children: ReactNode }) {
  return (
    <li data-testid={id} className="text-meta text-ink-muted">
      <strong className="text-lg font-bold text-ink tabular-nums">{value}</strong> {children}
    </li>
  );
}

// The talk in four numbers. There is no average when the server gives none.
export function TalkFacts({ talk }: { talk: TalkView }) {
  return (
    <ul data-testid={IDS.facts} className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
      <Fact id={IDS.factJoined} value={talk.joined}>
        joined
      </Fact>
      <Fact id={IDS.factQuestions} value={talk.questions.length}>
        {talk.questions.length === 1 ? 'question' : 'questions'}
      </Fact>
      {talk.averageAnswered !== null && (
        <Fact id={IDS.factAnswered} value={`${talk.averageAnswered}%`}>
          answered, on average
        </Fact>
      )}
      <Fact id={IDS.factMinutes} value={talk.minutes}>
        {talk.minutes === 1 ? 'minute' : 'minutes'}
      </Fact>
    </ul>
  );
}
