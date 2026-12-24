// Component-test stories for ResultRows. They live apart from the spec because a spec can't call emptyRows, and
// component testing drops a key of 0 written in one.
import { emptyRows } from './emptyRows';
import { ResultRow, ResultRows } from './ResultRows';

const ITEMS = ['Slow test runs', 'Flaky deploys', 'Unclear tickets'];

// A ranked list: empty until there is an order, then in that order. It stands in a body of the height given, as the
// rows are fitted to their parent's.
export function RankedStory({
  order,
  share = 0.5,
  height = 600,
}: {
  order: number[] | null;
  share?: number;
  height?: number;
}) {
  return (
    <div
      data-testid="body"
      style={{ display: 'flex', flexDirection: 'column', width: 1680, height }}
    >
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
    </div>
  );
}

// Scales rows and the ends' labels in a body of the height given, with a drawing in each track once `drawn`. The
// drawing takes its height from its shape, as the design's curve does: about 101 px in the track.
export function CurveStory({
  texts,
  height,
  drawn = true,
}: {
  texts: string[];
  height: number;
  drawn?: boolean;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: 1680, height }}>
      <ResultRows curve below={<span>{texts[0]}</span>}>
        {!drawn
          ? emptyRows(texts, false)
          : texts.map((text, position) => (
              <ResultRow
                key={position}
                position={position}
                label={text}
                value="3.8"
                spoken={`Counts for ${position}`}
              >
                <svg viewBox="0 0 700 110" style={{ display: 'block', width: '100%' }} />
              </ResultRow>
            ))}
      </ResultRows>
    </div>
  );
}
