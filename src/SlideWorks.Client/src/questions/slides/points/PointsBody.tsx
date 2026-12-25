import { useT } from '../../../i18n/useT';
import type { QuestionBodyProps } from '../bodies';
import { emptyRows } from '../emptyRows';
import { ResultRow, ResultRows } from '../ResultRows';
import { seenResults } from '../seenResults';
import { wholeNumber } from '../texts';

// The 100 points slide's body (SW-10, C7): one row per option, most first. Plain points show each option's average out
// of 100; quadratic voting shows its total votes, with the highest total filling the track.
export function PointsBody({ slots, screen, hidden }: QuestionBodyProps<'points'>) {
  const t = useT();
  const { options, voting } = slots;
  const results = seenResults(screen, 'points');
  if (results === null) return <ResultRows>{emptyRows(options, hidden)}</ResultRows>;
  const quadratic = voting === 'quadratic';
  // What fills a whole track.
  const full = quadratic ? Math.max(1, ...results.rows.map((row) => row.total)) : 100;
  return (
    <ResultRows>
      {results.order.map((position) => {
        const { average, total } = results.rows[position];
        const number = quadratic ? total : average;
        return (
          <ResultRow
            key={position}
            position={position}
            label={options[position]}
            share={number === null ? undefined : number / full}
            value={number === null ? null : wholeNumber(t, number)}
          />
        );
      })}
    </ResultRows>
  );
}
