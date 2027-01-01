import { useId, useRef } from 'react';
import {
  entryText,
  fillOf,
  isStacked,
  segmentOf,
  slicePath,
  SLICE_RADIUS,
  TEXT_END,
  WHEEL_RADIUS,
  type Slice,
} from './slices';
import { SLIDE_WHEEL_TEST_IDS as IDS } from './testIds';
import { useMeasure } from './useMeasure';
import styles from './Wheel.module.css';

const lineHeightOf = (line: string) => (isStacked(line) ? 1.3 : 1.12);

type WheelSlicesProps = {
  slices: Slice[];
  // The place in slices of the one to keep bright and outline while the others fade, or -1.
  lit: number;
};

// The slices and their entries, each set along its slice with its end at the rim.
export function WheelSlices({ slices, lit }: WheelSlicesProps) {
  const ref = useRef<SVGSVGElement>(null);
  const measure = useMeasure(ref);
  const count = slices.length;
  const outside = useId().replace(/:/g, '');
  return (
    <svg ref={ref} className={styles.slices} viewBox={`-${WHEEL_RADIUS} -${WHEEL_RADIUS} 920 920`}>
      {slices.map(({ index, name }, i) => {
        const { size, lines } = entryText(name, count, measure);
        const height = Math.max(...lines.map(lineHeightOf));
        return (
          <g
            key={index}
            data-testid={IDS.slice}
            data-fill={fillOf(i, count)}
            className={lit >= 0 && lit !== i ? styles.dim : undefined}
          >
            {count === 1 ? <circle r={SLICE_RADIUS} /> : <path d={slicePath(i, count)} />}
            <g transform={`rotate(${i * segmentOf(count)})`}>
              {lines.map((line, k) => (
                <text
                  key={k}
                  x={TEXT_END}
                  // The block of lines is centred on the slice's middle.
                  y={((k - (lines.length - 1) / 2) * height + 0.35) * size}
                  textAnchor="end"
                  fontSize={size}
                >
                  {line}
                </text>
              ))}
            </g>
          </g>
        );
      })}
      {lit >= 0 && count > 1 ? <Outline id={outside} d={slicePath(lit, count)} /> : null}
    </svg>
  );
}

// Drawn after every slice, so over its neighbours, and only outside the picked one, which keeps its sides and its
// text whole. The rim leaves it just the room: the slices end 9 px inside the wheel.
function Outline({ id, d }: { id: string; d: string }) {
  const edge = WHEEL_RADIUS;
  return (
    <g data-testid={IDS.outline} className={styles.outline} clipPath={`url(#${id})`}>
      <clipPath id={id}>
        <path d={`M-${edge} -${edge}H${edge}V${edge}H-${edge}Z${d}`} clipRule="evenodd" />
      </clipPath>
      <path className={styles.light} d={d} />
      <path d={d} />
    </g>
  );
}
