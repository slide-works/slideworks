import { Bars } from '../Bars';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { barsOf } from './bars';

export function Points({ answers, round, other }: KindProps<'points'>) {
  return (
    <div data-testid={IDS.points}>
      <Bars rows={barsOf(answers, round.answered, other)} />
    </div>
  );
}
