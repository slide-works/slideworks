import type { DrawTokens } from '../../../drawings/tokens';
import { CountedRowNames } from '../countedRows';
import type { BoxPlotData } from '../box-plot';
import { coloursOf } from './colours';
import {
  COMPARE_SIZE,
  END_GAP,
  END_SIZE,
  HEADING_SIZE,
  LEAD_SIZE,
  SIDE,
  TICK_SIZE,
  TYPICAL,
  TYPICAL_SIZE,
  WORDS_SIZE,
  type BoxPlotLayout,
} from './layout';

const CAP = 11;
const MARK = 6;
const STROKE = 4;
// A box narrower than this leaves its mark on the card, not on the box.
const NARROW_BOX = 18;

export function Plot({
  data,
  layout,
  width,
  height,
  t,
}: {
  data: BoxPlotData;
  layout: BoxPlotLayout;
  width: number;
  height: number;
  t: DrawTokens;
}) {
  const c = coloursOf(t);
  const { rows, names, top, bottom, boxHeight, headerY, ticks, compare } = layout;
  // Words over lines carry a ring of the card, so a gridline never runs through a letter.
  const halo = {
    stroke: t.card,
    strokeWidth: 8,
    strokeLinejoin: 'round',
    paintOrder: 'stroke',
  } as const;
  return (
    <svg width={width} height={height} aria-hidden="true" fontFamily={t.fontBody}>
      {ticks.map((tick, i) => (
        <g key={i}>
          <line x1={tick.at} x2={tick.at} y1={top} y2={bottom} stroke={t.grid} strokeWidth={1.5} />
          <text
            data-tick={i}
            x={tick.x}
            y={bottom + 36}
            textAnchor="middle"
            fontSize={TICK_SIZE}
            fill={c.quietText}
          >
            {tick.text}
          </text>
        </g>
      ))}
      {compare && (
        <g>
          <line
            data-compare
            x1={compare.at}
            x2={compare.at}
            y1={top - 4}
            y2={bottom}
            stroke={c.line}
            strokeWidth={4}
            strokeDasharray="1 11"
            strokeLinecap="round"
          />
          <text
            data-compare-name
            x={compare.x}
            y={headerY}
            textAnchor="middle"
            fontSize={COMPARE_SIZE}
            fontWeight={600}
            fill={c.valueText}
          >
            {compare.text}
          </text>
        </g>
      )}
      <text
        data-typical-heading
        x={width - SIDE}
        y={headerY}
        textAnchor="end"
        fontSize={HEADING_SIZE}
        fontWeight={600}
        fill={c.quietText}
      >
        {TYPICAL}
      </text>
      <CountedRowNames
        rows={data.rows}
        of={data.of}
        layout={names}
        tokens={t}
        left={SIDE}
        centres={rows.map((r) => r.centre)}
        headerY={headerY}
      />
      {rows.map((row, i) => {
        const lead = data.rows[i]!.highlight === true;
        const y = row.centre;
        const stroke = lead ? c.lead : c.line;
        const boxWidth = row.p75 - row.p25;
        const narrow = boxWidth < NARROW_BOX;
        // Half of a card-coloured mark on a side of the box is lost on the card, and the other half trims the box.
        const onSide = lead && Math.min(row.p50 - row.p25, row.p75 - row.p50) <= MARK;
        const inked = narrow || onSide;
        const reach = boxHeight / 2 + (inked ? 4 : 0);
        // A cap the box would cover in part is left out: it would show as a sliver at the box's side.
        const caps = [
          { x: row.p5, clear: row.p25 - row.p5 },
          { x: row.p95, clear: row.p95 - row.p75 },
        ].filter((cap) => cap.clear >= STROKE / 2);
        return (
          <g key={i}>
            {i > 0 && (
              <line
                x1={SIDE}
                x2={width - SIDE}
                y1={row.top}
                y2={row.top}
                stroke={t.grid}
                strokeWidth={1.5}
              />
            )}
            <line
              data-line={i}
              x1={row.p5}
              x2={row.p95}
              y1={y}
              y2={y}
              stroke={stroke}
              strokeWidth={STROKE}
            />
            {caps.map(({ x }, end) => (
              <line
                key={end}
                data-cap={i}
                x1={x}
                x2={x}
                y1={y - CAP}
                y2={y + CAP}
                stroke={stroke}
                strokeWidth={STROKE}
                strokeLinecap="round"
              />
            ))}
            <rect
              data-box={i}
              x={row.p25}
              y={y - boxHeight / 2}
              width={boxWidth}
              height={boxHeight}
              rx={8}
              fill={lead ? c.lead : c.box}
            />
            <line
              data-mark={i}
              x1={row.p50}
              x2={row.p50}
              y1={y - reach}
              y2={y + reach}
              stroke={lead && !inked ? c.leadMark : c.mark}
              strokeWidth={MARK}
            />
            {row.end !== undefined && (
              <text
                {...halo}
                data-end={i}
                x={row.p95 + END_GAP}
                y={y + 9}
                fontSize={END_SIZE}
                fill={c.quietText}
              >
                {row.end}
              </text>
            )}
            <text
              data-typical={i}
              x={width - SIDE}
              y={y + 12}
              textAnchor="end"
              fontSize={lead ? LEAD_SIZE : TYPICAL_SIZE}
              fontWeight={700}
              fill={lead ? c.leadText : c.valueText}
            >
              {row.typical}
            </text>
            {row.words && (
              <g fontSize={WORDS_SIZE}>
                <text
                  {...halo}
                  data-words="half"
                  x={row.words.half.x}
                  y={row.words.half.y}
                  textAnchor="middle"
                  fontWeight={700}
                  fill={c.leadText}
                >
                  {row.words.half.text}
                </text>
                <text
                  {...halo}
                  data-words="tail"
                  x={row.words.tail.x}
                  y={row.words.tail.y}
                  textAnchor={row.words.tail.anchor}
                  fontWeight={600}
                  fill={c.valueText}
                >
                  {row.words.tail.text}
                </text>
              </g>
            )}
          </g>
        );
      })}
      <line x1={SIDE} x2={width - SIDE} y1={bottom} y2={bottom} stroke={t.grid} strokeWidth={2} />
    </svg>
  );
}
