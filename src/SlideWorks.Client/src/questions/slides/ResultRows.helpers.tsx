// Component-test stories for ResultRows. They live apart from the spec because a spec can't call emptyRows, and
// component testing drops a key of 0 written in one.
import { emptyRows } from './emptyRows';
import { ResultRow, ResultRows } from './ResultRows';

const ITEMS = ['Slow test runs', 'Flaky deploys', 'Unclear tickets'];

// A ranked list: empty until there is an order, then in that order.
export function RankedStory({ order, share = 0.5 }: { order: number[] | null; share?: number }) {
  return (
    <ResultRows>
      {order === null
        ? emptyRows(ITEMS, true, true)
        : order.map((position, place) => (
            <ResultRow
              key={position}
              position={position}
              place={place + 1}
              label={ITEMS[position]}
              value={null}
              share={share}
            />
          ))}
    </ResultRows>
  );
}

// Scales rows with a drawing in each track and the ends' labels, in a body of the height given.
export function CurveStory({ texts, height }: { texts: string[]; height: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: 1680, height }}>
      <ResultRows curve below={<span>{texts[0]}</span>}>
        {texts.map((text, position) => (
          <ResultRow
            key={position}
            position={position}
            label={text}
            value="3.8"
            spoken={`Counts for ${position}`}
          >
            <svg style={{ display: 'block', width: '100%', height: 'var(--question-curve)' }} />
          </ResultRow>
        ))}
      </ResultRows>
    </div>
  );
}
