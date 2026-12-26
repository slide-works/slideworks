import type { DrawTokens } from '../../../drawings/tokens';
import type { ConfidenceIntervalData } from '../confidence-interval';
import { CountedRowNames } from '../countedRows';
import { coloursOf } from './colours';
import {
  DIRECTION_SIZE,
  HEADING_SIZE,
  PAD,
  RANGE_SIZE,
  RANGE_WEIGHT,
  TICK_SIZE,
  stackOf,
  type IntervalLayout,
} from './layout';
import { NO_CHANGE, directions } from './words';

// A row too short for the large marks draws them smaller.
const LARGE = { drop: 12, bar: 16, disc: 15, ring: 4, range: 21 };
const SMALL = { drop: 9, bar: 12, disc: 11, ring: 3, range: 13 };
const LARGE_ROW = 68;

export function IntervalDrawing({
  data,
  width,
  height,
  layout,
  t,
}: {
  data: ConfidenceIntervalData;
  width: number;
  height: number;
  layout: IntervalLayout;
  t: DrawTokens;
}) {
  const { header, names, type, rows, centres, rowHeight, top, bottom, left, right, x } = layout;
  const colours = coloursOf(t);
  const mark = rowHeight >= LARGE_ROW ? LARGE : SMALL;
  const [leftWords, rightWords] = directions(data);
  return (
    <svg width={width} height={height} aria-hidden="true" fontFamily={t.fontBody}>
      {header.lines.map((line, i) => (
        <text
          key={i}
          data-top-line
          x={PAD}
          y={header.ys[i]}
          fontSize={header.size}
          fontWeight={500}
          fill={t.muted}
        >
          {line}
        </text>
      ))}
      {layout.ticks.map((tick, i) => (
        <g key={i}>
          <line x1={tick.x} x2={tick.x} y1={top} y2={bottom} stroke={t.grid} strokeWidth={1.5} />
          {tick.label !== undefined && (
            <text
              data-tick={tick.label}
              x={tick.x}
              y={bottom + 36}
              textAnchor="middle"
              fontSize={TICK_SIZE}
              fill={t.muted}
            >
              {tick.label}
            </text>
          )}
        </g>
      ))}
      {rows.slice(1).map((_, i) => (
        <line
          key={i}
          x1={PAD}
          x2={width - PAD}
          y1={top + rowHeight * (i + 1)}
          y2={top + rowHeight * (i + 1)}
          stroke={t.grid}
          strokeWidth={1.5}
        />
      ))}
      <line x1={PAD} x2={width - PAD} y1={bottom} y2={bottom} stroke={t.grid} strokeWidth={2} />
      <line
        data-no-change
        x1={layout.zero}
        x2={layout.zero}
        y1={top - 8}
        y2={bottom}
        stroke={t.ink}
        strokeWidth={3}
      />
      <text
        x={layout.noChangeX}
        y={top - 20}
        textAnchor="middle"
        fontSize={HEADING_SIZE}
        fontWeight={600}
        fill={t.ink}
      >
        {NO_CHANGE}
      </text>
      <text
        data-direction="left"
        x={left}
        y={bottom + 78}
        fontSize={DIRECTION_SIZE}
        fontWeight={600}
        fill={t.muted}
      >
        {leftWords}
      </text>
      <text
        data-direction="right"
        x={right}
        y={bottom + 78}
        textAnchor="end"
        fontSize={DIRECTION_SIZE}
        fontWeight={600}
        fill={t.muted}
      >
        {rightWords}
      </text>
      <CountedRowNames
        rows={data.rows}
        of={data.of}
        layout={names}
        tokens={t}
        left={PAD}
        centres={centres}
        headerY={top - 20}
      />
      {data.rows.map((row, i) => {
        const written = rows[i]!;
        const tone = colours[written.result];
        const centre = centres[i]!;
        const barY = centre + mark.drop;
        const { stacked, effectSize, resultSize } = type;
        // Stacked, the two lines are centred on the row; beside, they share a baseline.
        const stack = stackOf(effectSize, resultSize);
        const effectY = stacked
          ? centre - stack.height / 2 + stack.effect
          : centre + effectSize * 0.36;
        const resultY = stacked ? centre - stack.height / 2 + stack.result : effectY;
        return (
          <g key={i} data-result={written.result}>
            <rect
              data-bar={i}
              x={x(row.low)}
              y={barY - mark.bar / 2}
              width={x(row.high) - x(row.low)}
              height={mark.bar}
              rx={Math.min(8, (x(row.high) - x(row.low)) / 2)}
              fill={tone.pale}
            />
            <circle
              data-disc={i}
              cx={x(row.effect)}
              cy={barY}
              r={mark.disc}
              fill={tone.full}
              stroke={t.card}
              strokeWidth={mark.ring}
            />
            <text
              data-range={i}
              x={layout.rangeX[i]}
              y={barY - mark.range}
              textAnchor="middle"
              fontSize={RANGE_SIZE}
              fontWeight={RANGE_WEIGHT}
              fill={t.muted}
              stroke={t.card}
              strokeWidth={8}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {written.range}
            </text>
            <text
              data-effect={i}
              x={layout.effectX}
              y={effectY}
              textAnchor="end"
              fontSize={effectSize}
              fontWeight={700}
              fill={tone.text}
            >
              {written.effect}
            </text>
            <text
              data-verdict={i}
              x={layout.resultX}
              y={resultY}
              textAnchor={stacked ? 'end' : 'start'}
              fontSize={resultSize}
              fontWeight={600}
              fill={tone.text}
            >
              {written.verdict}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
