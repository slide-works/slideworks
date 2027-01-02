import { Bars } from '../Bars';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { barsOf } from './bars';

export function Choices({ answers, round, other }: KindProps<'choices'>) {
  return (
    <div data-testid={IDS.choices}>
      <Bars rows={barsOf(answers, round.answered, other)} />
    </div>
  );
}
