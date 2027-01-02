import { Bars } from '../Bars';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { barsOf } from './bars';

export function Scales({ answers, round, other }: KindProps<'scales'>) {
  return (
    <div data-testid={IDS.scales}>
      <Bars rows={barsOf(answers, round.answered, other)} />
    </div>
  );
}
