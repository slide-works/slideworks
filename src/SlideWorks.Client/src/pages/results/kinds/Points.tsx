import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

export function Points(props: KindProps<'points'>) {
  void props;
  // TODO: an empty box until this kind of answers is drawn here.
  return <div data-testid={IDS.points} />;
}
