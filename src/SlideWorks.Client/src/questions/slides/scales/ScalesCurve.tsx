import type { CSSProperties } from 'react';
import { across, curvePath, HEIGHT, WIDTH } from './curve';
import styles from './ScalesCurve.module.css';
import { SCALES_SLIDE_TEST_IDS as IDS } from './testIds';

const percent = (share: number) => `${(across(share) / WIDTH) * 100}%`;

// One statement's answers: the curve of the counts over the axis, a dot for each step and a large one at the average,
// given as its share of the scale (0 at the lowest step, 1 at the highest), or null when nobody rated the statement.
// Only the curve is stretched to the track's width. The dots are placed in percent, so they stay round.
export function ScalesCurve({ counts, average }: { counts: number[]; average: number | null }) {
  const path = curvePath(counts);
  return (
    <svg data-testid={IDS.drawing} className={styles.drawing}>
      <svg
        y="8%"
        width="100%"
        height="72%"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        overflow="visible"
      >
        <path
          data-testid={IDS.curve}
          className={styles.curve}
          d={path}
          // As a style too: a change of the property, unlike one of the attribute, can be moved smoothly.
          style={{ d: `path("${path}")` } as CSSProperties}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <line className={styles.axis} x1="0" x2="100%" y1="80%" y2="80%" />
      {counts.map((_, step) => (
        <circle
          key={step}
          className={styles.step}
          cx={percent(step / (counts.length - 1))}
          cy="80%"
        />
      ))}
      {average === null ? null : (
        <circle
          data-testid={IDS.average}
          className={styles.average}
          cx={percent(average)}
          cy="80%"
          style={{ cx: percent(average) } as CSSProperties}
        />
      )}
    </svg>
  );
}
