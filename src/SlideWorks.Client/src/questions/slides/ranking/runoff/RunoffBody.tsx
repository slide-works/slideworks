import type { QuestionBodyProps } from '../../bodies';
import { emptyRows } from '../../emptyRows';
import { ResultRows } from '../../ResultRows';

// The run-off: one row per item.
// TODO: a column per count replaces the empty tracks of a round with results.
export function RunoffBody({ slots, hidden }: QuestionBodyProps<'ranking'>) {
  return <ResultRows>{emptyRows(slots.items, hidden)}</ResultRows>;
}
