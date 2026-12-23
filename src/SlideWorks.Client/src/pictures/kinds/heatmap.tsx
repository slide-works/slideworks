import { useRef } from 'react';
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { fontOf, useDrawTokens, windowToneFor, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import {
  VISUALLY_HIDDEN,
  shownLabels,
  textWidth,
  tickWords,
  ticksFor,
  valueWords,
} from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

export type HeatmapData = {
  x: string[];
  y: string[];
  values: (number | null)[][];
  unit?: string;
  peak?: string;
};

const TEXT = 22;
const STRIP = 44;
const BOTTOM = 40;
const SIDE = 24;
const GAP = 3;
// The palest cell still shows against the card: a share of the accent.
const FLOOR = 0.14;

export const REFUSED =
  "The heatmap doesn't fit this slot: shorten the row names or the peak label, use fewer rows or columns, or put it in a wider slot.";

// Every filled cell as [row, column, value]; the peak is the highest, the first in reading order (top row, left to right) when
// several share it.
export function peakOf(
  values: HeatmapData['values'],
): { row: number; col: number; tied: number } | undefined {
  let best: { row: number; col: number; tied: number } | undefined;
  let high = -Infinity;
  values.forEach((r, row) =>
    r.forEach((v, col) => {
      if (v === null) return;
      if (v > high) {
        high = v;
        best = { row, col, tied: 1 };
      } else if (v === high && best) best.tied++;
    }),
  );
  return best;
}

const allValues = (data: HeatmapData) => data.values.flat().filter((v): v is number => v !== null);

// The words of one value: every cell, the peak and the axis agree because they all come from one set of ticks.
export const wordsFor = (data: HeatmapData) => {
  const nums = allValues(data);
  const ticks = nums.length > 0 ? ticksFor(nums, 4, false) : undefined;
  const say = (v: number) => (ticks ? valueWords(v, ticks, data.unit) : String(v));
  return { ticks, say };
};

const textsOf = (data: HeatmapData) => {
  const { ticks, say } = wordsFor(data);
  return [
    ...data.x,
    ...data.y,
    data.peak ?? '',
    ...(ticks ? tickWords(ticks) : []),
    ...allValues(data).map(say),
  ];
};

// The share of the accent a cell is drawn with, from the lowest to the highest value; all equal is all at the top.
export const shareOf = (v: number, low: number, high: number) =>
  high === low ? 1 : FLOOR + (1 - FLOOR) * ((v - low) / (high - low));

// The text colour with the most contrast on a cell colour; the full ink or the card, never anything else.
export const textOn = (cell: string, t: DrawTokens) =>
  contrastRatio(t.ink, cell) >= contrastRatio(t.card, cell) ? t.ink : t.card;

export type HeatLayout = {
  left: number;
  cw: number;
  ch: number;
  shown: Set<number>;
  numberInside: boolean;
  xWidths: number[];
  strip: string;
};

export function layoutHeat(
  data: HeatmapData,
  width: number,
  height: number,
  family: string,
  t: DrawTokens,
): HeatLayout | undefined {
  const { say } = wordsFor(data);
  const widestY = Math.max(...data.y.map((l) => textWidth(l, family, TEXT, 500)));
  const left = SIDE + widestY + 16;
  const cw = (width - left - SIDE) / data.x.length;
  const ch = (height - STRIP - BOTTOM) / data.y.length;
  if (left > width * 0.4 || cw < 12 || ch < TEXT * 1.2) return undefined;
  const widestX = Math.max(...data.x.map((l) => textWidth(l, family, TEXT, 500)));
  // A label wider than its cell can reach past the picture at either end, so the end labels are moved inwards (and the ones
  // between are chosen with that room taken off).
  const reach = Math.max(0, widestX / 2 + 4 - SIDE - cw / 2);
  const shown = shownLabels(data.x.length, (data.x.length - 1) * cw - 2 * reach, widestX);
  const peak = peakOf(data.values);
  const strip = peak
    ? `${data.peak ?? 'Highest'}: ${say(data.values[peak.row]![peak.col]!)}, ${data.y[peak.row]} ${data.x[peak.col]}`
    : 'No values';
  if (textWidth(strip, family, TEXT, 600) > width - 2 * SIDE) return undefined;
  const widest = Math.max(...allValues(data).map((v) => textWidth(say(v), family, TEXT, 700)), 0);
  void t;
  const xWidths = data.x.map((l) => textWidth(l, family, TEXT, 500));
  return {
    left,
    cw,
    ch,
    shown,
    xWidths,
    numberInside: widest + 8 <= cw - GAP && ch >= TEXT * 1.4,
    strip,
  };
}

function Grid({
  data,
  width,
  height,
  layout,
  t,
}: {
  data: HeatmapData;
  width: number;
  height: number;
  layout: HeatLayout;
  t: DrawTokens;
}) {
  const { say } = wordsFor(data);
  const nums = allValues(data);
  const low = Math.min(...nums);
  const high = Math.max(...nums);
  const peak = peakOf(data.values);
  const { left, cw, ch } = layout;
  const gridTop = STRIP;
  return (
    <>
      <svg
        width={width}
        height={height}
        style={{ position: 'absolute', left: 0, top: 0 }}
        aria-hidden="true"
      >
        {data.values.map((r, row) =>
          r.map((v, col) => {
            const x = left + col * cw + GAP / 2;
            const y = gridTop + row * ch + GAP / 2;
            const isPeak = peak?.row === row && peak.col === col;
            if (v === null)
              return (
                <rect
                  key={`${row}-${col}`}
                  data-cell
                  data-empty="true"
                  data-row={row}
                  data-col={col}
                  x={x}
                  y={y}
                  width={cw - GAP}
                  height={ch - GAP}
                  rx={6}
                  fill="none"
                  stroke={t.grid}
                  strokeWidth={1.5}
                />
              );
            const fill = mixColours(t.accent, t.card, shareOf(v, low, high));
            return (
              <g key={`${row}-${col}`}>
                <rect
                  data-cell
                  data-row={row}
                  data-col={col}
                  data-value={v}
                  data-fit
                  x={x}
                  y={y}
                  width={cw - GAP}
                  height={ch - GAP}
                  rx={6}
                  fill={fill}
                />
                {isPeak ? (
                  <rect
                    data-peak
                    x={x + 1.5}
                    y={y + 1.5}
                    width={cw - GAP - 3}
                    height={ch - GAP - 3}
                    rx={5}
                    fill="none"
                    stroke={textOn(fill, t)}
                    strokeWidth={3}
                  />
                ) : null}
              </g>
            );
          }),
        )}
      </svg>
      {data.y.map((label, row) => (
        <span
          key={`y${row}`}
          data-ylabel={row}
          style={{
            position: 'absolute',
            left: SIDE,
            top: gridTop + row * ch,
            height: ch,
            display: 'flex',
            alignItems: 'center',
            fontSize: TEXT,
            fontWeight: 500,
            lineHeight: 1.25,
            color: t.ink,
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </span>
      ))}
      {data.x.map((label, col) =>
        layout.shown.has(col) ? (
          <span
            key={`x${col}`}
            data-xlabel={col}
            style={{
              position: 'absolute',
              top: gridTop + data.y.length * ch + 8,
              left: Math.min(
                Math.max(left + col * cw + cw / 2, layout.xWidths[col]! / 2 + 4),
                width - layout.xWidths[col]! / 2 - 4,
              ),
              transform: 'translateX(-50%)',
              fontSize: TEXT,
              fontWeight: 500,
              lineHeight: 1.25,
              color: t.muted,
              whiteSpace: 'nowrap',
            }}
          >
            {label}
          </span>
        ) : null,
      )}
      <span
        data-strip
        style={{
          position: 'absolute',
          left: SIDE,
          top: 0,
          height: STRIP,
          display: 'flex',
          alignItems: 'center',
          fontSize: TEXT,
          fontWeight: 600,
          lineHeight: 1.25,
          color: t.ink,
          whiteSpace: 'nowrap',
        }}
      >
        {layout.strip}
      </span>
      {layout.numberInside && peak ? (
        <span
          data-peak-number
          style={{
            position: 'absolute',
            left: left + peak.col * cw,
            top: gridTop + peak.row * ch,
            width: cw,
            height: ch,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: TEXT,
            fontWeight: 700,
            lineHeight: 1.25,
            color: textOn(mixColours(t.accent, t.card, 1), t),
            whiteSpace: 'nowrap',
          }}
        >
          {say(data.values[peak.row]![peak.col]!)}
        </span>
      ) : null}
    </>
  );
}

const describe = (data: HeatmapData) => {
  const { say } = wordsFor(data);
  const peak = peakOf(data.values);
  const rows = data.y.map(
    (label, row) =>
      `${label}: ${data.x.map((x, col) => `${x} ${data.values[row]![col] === null ? 'empty' : say(data.values[row]![col]!)}`).join(', ')}.`,
  );
  const top = peak
    ? `Highest: ${say(data.values[peak.row]![peak.col]!)} at ${data.y[peak.row]}, ${data.x[peak.col]}${peak.tied > 1 ? `, shared by ${peak.tied} cells, the first in reading order is marked` : ''}${data.peak ? ` (${data.peak})` : ''}.`
    : 'Every cell is empty.';
  return [top, ...rows].join(' ');
};

function Draw({ data, width, height, tone: surface }: DrawProps<HeatmapData>) {
  const ref = useRef<HTMLElement>(null);
  const first = useDrawTokens(ref, surface);
  const tone = first === undefined ? surface : windowToneFor(first.card);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [500, 600, 700]);
  const layout =
    t && fonts.state === 'ready' ? layoutHeat(data, width, height, t.fontBody, t) : undefined;
  return (
    <figure
      ref={ref}
      aria-label={`Heatmap, ${data.y.length} rows by ${data.x.length} columns`}
      className="m-0"
      style={{ width, height, position: 'relative', ...(t ? fontOf(t) : {}) }}
    >
      {t && layout ? (
        <Grid data={data} width={width} height={height} layout={layout} t={t} />
      ) : t && fonts.state === 'ready' ? (
        <div data-drawing="failed" data-drawing-error={REFUSED} style={{ width, height }} />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{describe(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<HeatmapData> = {
  name: 'heatmap',
  check(data, c) {
    const rule = c.object({
      x: c.list(2, 24, c.text(10)),
      y: c.list(2, 10, c.text(20)),
      values: c.list(1, 10, c.list(1, 24, c.nullable(c.number()))),
      unit: c.optional(c.text(8)),
      peak: c.optional(c.text(40)),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    if (read.values.length !== read.y.length)
      c.fail('data.values', `${read.values.length} rows, but there are ${read.y.length} y labels`);
    read.values.forEach((row, i) => {
      if (row.length !== read.x.length)
        c.fail(
          `data.values[${i}]`,
          `${row.length} values, but there are ${read.x.length} x labels`,
        );
    });
    return c.ok() ? read : undefined;
  },
  Draw,
};
