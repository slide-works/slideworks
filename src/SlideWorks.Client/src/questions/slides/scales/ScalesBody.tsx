import type { QuestionBodyProps } from '../bodies';
import { EmptyRows } from '../ResultRows';

// The scales slide's body: one row per statement.
// TODO: each row's curve, its average and the names of the two ends replace the empty tracks of a round with results.
export function ScalesBody({ slots, hidden }: QuestionBodyProps<'scales'>) {
  return <EmptyRows texts={slots.statements} hidden={hidden} />;
}
