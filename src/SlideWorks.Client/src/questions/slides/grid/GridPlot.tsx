import type { GridResults } from '../../types';
import { discsOf, dotRadius, spotOf, type Plot } from './geometry';
import styles from './GridBody.module.css';
import {
  gridDiscTestId,
  gridDotsTestId,
  gridLineTestId,
  GRID_SLIDE_TEST_IDS as IDS,
} from './testIds';
import type { IdeaTone } from './tones';
import { toneStyle } from './toneStyle';
import { useMovingDiscs } from './useMovingDiscs';

type Props = { results: GridResults | null; plot: Plot; toneOf: (item: number) => IdeaTone };

// The grid: its two middle lines and, with results, the faint answers, a line from each true spot to a disc that had
// to move off it, and the numbered averages. It is drawn for the eye only: the list of ideas says the places.
export function GridPlot({ results, plot, toneOf }: Props) {
  const { width, height } = plot;
  const { radius, discs } = discsOf(results?.rows ?? [], plot);
  const moving = useMovingDiscs(discs, `${width}x${height}`);
  // Dots of one idea are see-through together, so the order of ideas' groups and of dots shows: fix both, whatever
  // order the dots arrive in.
  const dots = [...(results?.dots ?? [])].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const moved = discs.filter(({ spot, place }) => spot.x !== place.x || spot.y !== place.y);
  return (
    <svg
      data-testid={IDS.plot}
      aria-hidden="true"
      direction="ltr"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block shrink-0"
    >
      <rect className={styles.frame} x="1" y="1" width={width - 2} height={height - 2} rx="14" />
      <path
        className={styles.middle}
        d={`M${width / 2} 1V${height - 1}M1 ${height / 2}H${width - 1}`}
      />
      {[...new Set(dots.map(([item]) => item))].map((item) => {
        const tone = toneOf(item);
        const marks = [tone.ringed ? styles.hollow : styles.solid, tone.faint ? styles.edged : ''];
        return (
          <g
            key={item}
            data-testid={gridDotsTestId(item)}
            className={marks.join(' ')}
            style={toneStyle(tone)}
          >
            {dots
              .filter((dot) => dot[0] === item)
              .map(([, x, y, count]) => {
                const spot = spotOf(x, y, plot);
                return (
                  <circle
                    key={`${x}-${y}`}
                    data-testid={IDS.dot}
                    cx={spot.x}
                    cy={spot.y}
                    r={dotRadius(count)}
                  />
                );
              })}
          </g>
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
      {discs.map(({ item, place }) => {
        const tone = toneOf(item);
        return (
          <g
            key={item}
            ref={moving(item)}
            data-testid={gridDiscTestId(item)}
            data-ringed={tone.ringed ? '' : undefined}
            style={toneStyle(tone)}
          >
            <circle
              className={`${styles.disc} ${tone.faint ? styles.rimmed : ''}`}
              cx={place.x}
              cy={place.y}
              r={radius}
            />
            {tone.ringed ? (
              <circle className={styles.ring} cx={place.x} cy={place.y} r={radius - 4} />
            ) : null}
            <text
              className={styles.number}
              style={{ fontSize: Math.max(24, radius) }}
              x={place.x}
              y={place.y}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {item + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
