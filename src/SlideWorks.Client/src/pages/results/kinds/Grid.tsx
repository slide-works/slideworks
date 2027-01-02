import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

export function Grid(props: KindProps<'grid'>) {
  void props;
  // TODO: an empty box until this kind of answers is drawn here.
  return <div data-testid={IDS.grid} />;
}
