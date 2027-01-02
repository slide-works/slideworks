import { Bars } from '../Bars';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { barsOf } from './bars';

export function Ranking({ answers, round, other }: KindProps<'ranking'>) {
  return (
    <div data-testid={IDS.ranking}>
      {/* A round nobody answered had no run-off. */}
      {answers.find === 'winner' && round.answered > 0 && (
        <p className="mb-1.5 text-meta text-ink-muted">In the order of the run-off.</p>
      )}
      <Bars rows={barsOf(answers, round.answered, other)} />
    </div>
  );
}
