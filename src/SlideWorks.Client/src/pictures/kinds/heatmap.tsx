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
// The highest cell's outline, in the ink, drawn outside the cell's edge in the gap.
const OUTLINE = 2;
const BOTTOM = 40;
const SIDE = 24;
// The air between cells: 6 px with corners of 8 px when a cell is 40 px wide or more, as on the gallery sheet, 3 px with
// corners of 6 px when it is narrower.
const WIDE_CELL = 40;
export const gapFor = (cw: number) => (cw >= WIDE_CELL ? 6 : 3);
const cornerFor = (cw: number) => (cw >= WIDE_CELL ? 8 : 6);
// A cell's number reads on its own shade at 4.5:1 and the shade stands out of the card at 1.5:1; a little more is asked
// when the shades are chosen, so a value between two sampled shares cannot fall under.
const READABLE = 4.6;
const SHAPE = 1.5;
const STEPS = 400;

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
  // The number alone, for a cell: the unit is in the line above the grid.
  const plain = (v: number) => (ticks ? valueWords(v, ticks) : String(v));
  return { ticks, say, plain };
};

const textsOf = (data: HeatmapData) => {
  const { ticks, say, plain } = wordsFor(data);
  return [
    ...data.x,
    ...data.y,
    data.peak ?? '',
    ...(ticks ? tickWords(ticks) : []),
    ...allValues(data).map(say),
    ...allValues(data).map(plain),
  ];
};

// The text colour with the most contrast on a cell colour; the full ink or the card, never anything else.
export const textOn = (cell: string, t: DrawTokens) =>
  contrastRatio(t.ink, cell) >= contrastRatio(t.card, cell) ? t.ink : t.card;

const fillAt = (t: DrawTokens, share: number) => mixColours(t.accent, t.card, share);

// The shades of the one colour a number can be written on: every sampled share from the card to the accent whose fill stands
// out of the card and carries ink or card coloured text at 4.5:1. A middle shade can be too near both, so those are left
// out and the scale jumps over them.
const readable = new Map<string, number[]>();
function readableShares(t: DrawTokens): number[] {
  const key = `${t.ink}${t.card}${t.accent}`;
  const known = readable.get(key);
  if (known) return known;
  const shares: number[] = [];
  for (let k = 0; k <= STEPS; k++) {
    const fill = fillAt(t, k / STEPS);
    if (contrastRatio(textOn(fill, t), fill) >= READABLE && contrastRatio(fill, t.card) >= SHAPE)
      shares.push(k / STEPS);
  }
  if (shares.length === 0)
    throw new Error('no shade of the accent carries a number and stands out of the card');
  readable.set(key, shares);
  return shares;
}

// The share of the accent a cell is drawn with, from the lowest to the highest value. It is taken from the readable shades
// only, so a higher value is never paler than a lower one and all equal is all at the top.
export function shareOf(v: number, low: number, high: number, t: DrawTokens): number {
  const shares = readableShares(t);
  const at = (high === low ? 1 : (v - low) / (high - low)) * (shares.length - 1);
  const i = Math.min(Math.floor(at), shares.length - 1);
  const next = shares[i + 1];
  if (next === undefined) return shares[i]!;
  // Between two neighbouring samples the share is moved smoothly; across a jump over the unreadable band it takes the nearer.
  const a = shares[i]!;
  if (next - a <= 1.5 / STEPS) return a + (at - i) * (next - a);
  return at - i < 0.5 ? a : next;
}

export type HeatLayout = {
  left: number;
  cw: number;
  ch: number;
  shown: Set<number>;
  // A number in every cell: written when every one fits its cell at the full size, else only the highest cell's.
  numberInside: boolean;
  // The highest cell's number alone fits its cell (it is also in the line above the grid).
  peakInside: boolean;
  gap: number;
  xWidths: number[];
  strip: string;
};

export function layoutHeat(
  data: HeatmapData,
  width: number,
  height: number,
  family: string,
): HeatLayout | undefined {
  const { say, plain } = wordsFor(data);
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
    ? `${data.peak ?? 'Highest'}: ${say(data.values[peak.row]![peak.col]!)}, ${data.x[peak.col]}, ${data.y[peak.row]}`
    : 'No values';
  if (textWidth(strip, family, TEXT, 600) > width - 2 * SIDE) return undefined;
  const widest = Math.max(...allValues(data).map((v) => textWidth(plain(v), family, TEXT, 700)), 0);
  const xWidths = data.x.map((l) => textWidth(l, family, TEXT, 500));
  return {
    left,
    cw,
    ch,
    shown,
    xWidths,
    gap: gapFor(cw),
    numberInside: widest + 8 <= cw - gapFor(cw) && ch >= TEXT * 1.4,
    peakInside:
      peak !== undefined &&
      textWidth(plain(data.values[peak.row]![peak.col]!), family, TEXT, 700) + 8 <=
        cw - gapFor(cw) &&
      ch >= TEXT * 1.4,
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
  const { plain } = wordsFor(data);
  const nums = allValues(data);
  const low = Math.min(...nums);
  const high = Math.max(...nums);
  const peak = peakOf(data.values);
  const { left, cw, ch, gap } = layout;
  const corner = cornerFor(cw);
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
            const x = left + col * cw + gap / 2;
            const y = gridTop + row * ch + gap / 2;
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
                  width={cw - gap}
                  height={ch - gap}
                  rx={corner}
                  fill="none"
                  stroke={t.grid}
                  strokeWidth={1.5}
                />
              );
            const fill = mixColours(t.accent, t.card, shareOf(v, low, high, t));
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
                  width={cw - gap}
                  height={ch - gap}
                  rx={corner}
                  fill={fill}
                />
                {isPeak ? (
                  <rect
                    data-peak
                    x={x - OUTLINE / 2}
                    y={y - OUTLINE / 2}
                    width={cw - gap + OUTLINE}
                    height={ch - gap + OUTLINE}
                    rx={corner + OUTLINE / 2}
                    fill="none"
                    stroke={t.ink}
                    strokeWidth={OUTLINE}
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
      {data.values.map((r, row) =>
        r.map((v, col) => {
          const isPeak = peak?.row === row && peak.col === col;
          if (v === null || !(layout.numberInside || (isPeak && layout.peakInside))) return null;
          const fill = mixColours(t.accent, t.card, shareOf(v, low, high, t));
          return (
            <span
              key={`n${row}-${col}`}
              data-cell-number
              data-row={row}
              data-col={col}
              {...(isPeak ? { 'data-peak-number': true } : {})}
              style={{
                position: 'absolute',
                left: left + col * cw,
                top: gridTop + row * ch,
                width: cw,
                height: ch,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: TEXT,
                fontWeight: isPeak ? 700 : 600,
                lineHeight: 1.25,
                color: textOn(fill, t),
                whiteSpace: 'nowrap',
              }}
            >
              {plain(v)}
            </span>
          );
        }),
      )}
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
    t && fonts.state === 'ready' ? layoutHeat(data, width, height, t.fontBody) : undefined;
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
