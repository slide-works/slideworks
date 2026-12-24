import type { QuestionBodyProps } from '../bodies';
import { EmptyRows } from '../ResultRows';

// The 100 points slide's body: one row per option.
// TODO: the options, most points first, with their bars replace the empty tracks of a round with results.
export function PointsBody({ slots, hidden }: QuestionBodyProps<'points'>) {
  return <EmptyRows texts={slots.options} hidden={hidden} />;
}
