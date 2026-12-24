import { useT } from '../../../i18n/useT';
import { answersCount } from '../../guest/texts';
import type { QuestionBodyProps } from '../bodies';
import { emptyRows } from '../emptyRows';
import { ResultRow, ResultRows } from '../ResultRows';
import { seenResults } from '../seenResults';
import { averageScore, oneDecimal, wholeNumber } from '../texts';
import { ScalesCurve } from './ScalesCurve';
import { ScalesEnds } from './ScalesEnds';

// The scales slide's body (SW-10, C7): one row per statement, with the curve of its answers and their average, and the
// two ends of the scale under the tracks.
export function ScalesBody({ slots, screen, hidden }: QuestionBodyProps<'scales'>) {
  const t = useT();
  const { statements, minLabel, maxLabel } = slots;
  const results = seenResults(screen, 'scales');
  const ask = screen?.ask?.type === 'scales' ? screen.ask : null;
  const ends = (
    <ScalesEnds min={slots.min ?? 1} max={slots.max ?? 5} minLabel={minLabel} maxLabel={maxLabel} />
  );
  return (
    <ResultRows curve below={ends}>
      {results === null || ask === null
        ? emptyRows(statements, hidden)
        : statements.map((statement, position) => {
            const { average, counts } = results.rows[position];
            // What a screen reader hears in place of the drawn number: the average, then how many gave each step.
            const spoken = [
              ...(average === null ? [] : [averageScore(t, average)]),
              ...counts.map(
                (count, i) => `${wholeNumber(t, ask.min + i)}: ${answersCount(t, count)}`,
              ),
            ].join(', ');
            return (
              <ResultRow
                key={position}
                position={position}
                label={statement}
                value={average === null ? null : oneDecimal(t, average)}
                spoken={spoken}
              >
                <ScalesCurve
                  counts={counts}
                  average={average === null ? null : (average - ask.min) / (ask.max - ask.min)}
                />
              </ResultRow>
            );
          })}
    </ResultRows>
  );
}
