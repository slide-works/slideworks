import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

export function Words(props: KindProps<'words'>) {
  void props;
  // TODO: an empty box until this kind of answers is drawn here.
  return <div data-testid={IDS.words} />;
}
