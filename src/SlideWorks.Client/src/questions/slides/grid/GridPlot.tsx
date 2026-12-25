import type { GridResults } from '../../types';
import { discsOf, dotRadius, DISC_RADIUS, PLOT, spotOf } from './geometry';
import styles from './GridBody.module.css';
import { toneOf } from './tone';
import { gridDiscTestId, gridLineTestId, GRID_SLIDE_TEST_IDS as IDS } from './testIds';

// The grid: its two middle lines and, with results, the faint answers, a line from each true spot to a disc that had
// to move off it, and the numbered averages. It is drawn for the eye only: the list of ideas says the places.
export function GridPlot({ results }: { results: GridResults | null }) {
  const discs = results === null ? [] : discsOf(results.rows);
  // Dots are see-through, so the order they are painted in shows: fix it, whatever order they arrive in.
  const dots = [...(results?.dots ?? [])].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const moved = discs.filter(({ spot, place }) => spot.x !== place.x || spot.y !== place.y);
  return (
    <svg
      data-testid={IDS.plot}
      aria-hidden="true"
      direction="ltr"
      width={PLOT.width}
      height={PLOT.height}
      viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
      className="block shrink-0"
    >
      <rect
        className={styles.frame}
        x="1"
        y="1"
        width={PLOT.width - 2}
        height={PLOT.height - 2}
        rx="14"
      />
      <path
        className={styles.middle}
        d={`M${PLOT.width / 2} 1V${PLOT.height - 1}M1 ${PLOT.height / 2}H${PLOT.width - 1}`}
      />
      {dots.map(([item, x, y, count]) => {
        const spot = spotOf(x, y);
        return (
          <circle
            key={`${item}-${x}-${y}`}
            data-testid={IDS.dot}
            className={`${styles.dot} ${toneOf(item)}`}
            cx={spot.x}
            cy={spot.y}
            r={dotRadius(count)}
          />
        );
      })}
      {moved.map(({ item, spot, place }) => (
        <g key={item}>
          <line
            data-testid={gridLineTestId(item)}
            className={styles.line}
            x1={spot.x}
            y1={spot.y}
            x2={place.x}
            y2={place.y}
          />
          <circle className={styles.spot} cx={spot.x} cy={spot.y} r="4" />
        </g>
      ))}
      {discs.map(({ item, place }) => (
        <g key={item} data-testid={gridDiscTestId(item)} className={toneOf(item)}>
          <circle className={styles.disc} cx={place.x} cy={place.y} r={DISC_RADIUS} />
          <text
            className={styles.number}
            x={place.x}
            y={place.y}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {item + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}
