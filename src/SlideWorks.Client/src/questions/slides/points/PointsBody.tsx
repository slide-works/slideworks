import type { QuestionBodyProps } from '../bodies';
import { emptyRows } from '../emptyRows';
import { ResultRows } from '../ResultRows';

// The 100 points slide's body: one row per option.
// TODO: the options, most points first, with their bars replace the empty tracks of a round with results.
export function PointsBody({ slots, hidden }: QuestionBodyProps<'points'>) {
  return <ResultRows>{emptyRows(slots.options, hidden)}</ResultRows>;
}
