import { useT } from '../../../../i18n/useT';
import type { QuestionBodyProps } from '../../bodies';
import { emptyRows } from '../../emptyRows';
import { ResultRow, ResultRows } from '../../ResultRows';
import { seenResults } from '../../seenResults';
import { averagePlace } from '../../texts';

// The ranking slide's body by average place (SW-10, C7): one row per item, best first, with its place, a bar and the
// average. Until there are results, every item in written order with an empty track.
export function AverageBody({ slots, screen, hidden }: QuestionBodyProps<'ranking'>) {
  const t = useT();
  const { items } = slots;
  const results = seenResults(screen, 'ranking');
  return (
    <ResultRows>
      {results === null
        ? emptyRows(items, hidden, true)
        : results.order.map((position, index) => {
            const { average } = results.rows[position];
            return (
              <ResultRow
                key={position}
                position={position}
                place={index + 1}
                label={items[position]}
                // Full for an item everyone put first, empty for one everyone put last.
                share={average === null ? undefined : (items.length - average) / (items.length - 1)}
                value={average === null ? null : averagePlace(t, average)}
              />
            );
          })}
    </ResultRows>
  );
}
