import type { QuestionBodyProps } from '../bodies';
import { emptyRows } from '../emptyRows';
import { ResultRows } from '../ResultRows';

// The scales slide's body: one row per statement and the names of the two ends under the tracks.
// TODO: each row's curve and average replace the empty tracks of a round with results.
export function ScalesBody({ slots, hidden }: QuestionBodyProps<'scales'>) {
  const { statements, minLabel, maxLabel } = slots;
  const ends =
    minLabel || maxLabel ? (
      <div className="flex justify-between gap-8">
        <span dir="auto">{minLabel}</span>
        <span dir="auto">{maxLabel}</span>
      </div>
    ) : undefined;
  return (
    <ResultRows curve below={ends}>
      {emptyRows(statements, hidden)}
    </ResultRows>
  );
}
