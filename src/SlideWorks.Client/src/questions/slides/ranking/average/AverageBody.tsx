import type { QuestionBodyProps } from '../../bodies';
import { emptyRows } from '../../emptyRows';
import { ResultRows } from '../../ResultRows';

// The ranking by average place: one row per item.
// TODO: the items, best first, with their places, bars and averages replace the empty tracks of a round with results.
export function AverageBody({ slots, hidden }: QuestionBodyProps<'ranking'>) {
  return <ResultRows>{emptyRows(slots.items, hidden, true)}</ResultRows>;
}
