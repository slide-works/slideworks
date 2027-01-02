import { Bars } from '../Bars';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { barsOf } from './bars';

export function Ranking({ answers, round, other }: KindProps<'ranking'>) {
  return (
    <div data-testid={IDS.ranking}>
      {answers.find === 'winner' && (
        <p className="text-meta text-ink-muted">In the order of the run-off.</p>
      )}
      <Bars rows={barsOf(answers, round.answered, other)} />
    </div>
  );
}
