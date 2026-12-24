import { useRef } from 'react';
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { fontOf, useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import { VISUALLY_HIDDEN, shownLabels, textWidth, writeChanges } from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';
import { wrapWords } from './wordWrap';

export type HeatmapData = {
  x: string[];
  y: string[];
  values: (number | null)[][];
  unit?: string;
  peak?: string;
};

// Today's size of every text (SW-1659: the least; layoutHeat takes a larger one where the slot has room).
const TEXT = 22;
// Row and column labels and the line above the grid, largest first; the numbers in the cells go up to 4 px over their label.
export const LABEL_SIZES = [26, 24, 22] as const;
export const NUMBER_SIZES = [30, 28, 26, 24, 22] as const;
const NUMBER_OVER = 4;
// The line above the grid and the band under it follow the label size (44 and 40 px at 22).
const stripOf = (label: number) => label * 2;
const bottomOf = (label: number) => Math.round(label * 1.25) + 12;
// The highest cell's outline, in the ink, drawn outside the cell's edge in the gap.
const OUTLINE = 2;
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
// The least contrast, palest to strongest, the shades that carry a 4.5:1 number must span: under it values hardly show apart
// (a grey ink on Cobalt spans 1.2:1, the four built-in palettes 3.4:1 or more), so every shade from SHAPE up is used and no
// cell writes a number.
export const MIN_SPAN = 2;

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

// The words of every value (SW-1643 N2): written with the rule of writeChanges, each value as its own before and after, so one
// unit (K only when the highest is at least 10K and the lowest that is not 0 at least 0.1K) and one count of decimals serve
// the whole grid. `plain` is the number alone for a cell, `say` the same text with the unit, for the line above and the words.
export const wordsFor = (data: HeatmapData) => {
  const nums = allValues(data);
  if (nums.length === 0) return { say: (v: number) => String(v), plain: (v: number) => String(v) };
  const pairs = nums.map((v) => ({ before: v, after: v }));
  const plainText = writeChanges(pairs).after;
  const unitText = writeChanges(pairs, data.unit).after;
  const at = (v: number) => nums.indexOf(v);
  return {
    say: (v: number) => unitText[at(v)]!,
    plain: (v: number) => plainText[at(v)]!,
  };
};

const textsOf = (data: HeatmapData) => {
  const { say, plain } = wordsFor(data);
  return [
    ...data.x,
    ...data.y,
    data.peak ?? '',
    ...allValues(data).map(say),
    ...allValues(data).map(plain),
  ];
};

// The text colour with the most contrast on a cell colour; the full ink or the card, never anything else.
export const textOn = (cell: string, t: DrawTokens) =>
  contrastRatio(t.ink, cell) >= contrastRatio(t.card, cell) ? t.ink : t.card;

const fillAt = (t: DrawTokens, share: number) => mixColours(t.accent, t.card, share);

// The shades of the one colour, from the card to the accent. Normally only those a number can be written on: every sampled
// share whose fill stands out of the card and carries ink or card coloured text at 4.5:1 (a middle shade can be too near
// both, so the scale jumps over those). When those shades span less than MIN_SPAN, every shade from SHAPE up to the accent is
// used and no cell writes a number. When even the accent is under SHAPE on the card, there is no scale.
export type Scale = { shares: number[]; numbers: boolean } | { refused: string };
const scales = new Map<string, Scale>();
export function scaleOf(t: DrawTokens): Scale {
  const key = `${t.ink}${t.card}${t.accent}`;
  const known = scales.get(key);
  if (known) return known;
  const shares: number[] = [];
  const stands: number[] = [];
  for (let k = 0; k <= STEPS; k++) {
    const fill = fillAt(t, k / STEPS);
    const out = contrastRatio(fill, t.card) >= SHAPE;
    if (out) stands.push(k / STEPS);
    if (out && contrastRatio(textOn(fill, t), fill) >= READABLE) shares.push(k / STEPS);
  }
  const span =
    shares.length === 0
      ? 0
      : contrastRatio(fillAt(t, shares[0]!), fillAt(t, shares[shares.length - 1]!));
  const made: Scale =
    span >= MIN_SPAN
      ? { shares, numbers: true }
      : stands.length > 1
        ? { shares: stands, numbers: false }
        : {
            refused:
              "The heatmap can't be drawn on this look: its accent colour is too close to its card colour to tell shades apart. Choose a stronger accent or a lighter card.",
          };
  scales.set(key, made);
  return made;
}

// The share of the accent a cell is drawn with, from the lowest to the highest value. It is taken from the readable shades
// only, so a higher value is never paler than a lower one and all equal is all at the top.
export function shareOf(v: number, low: number, high: number, t: DrawTokens): number {
  const scale = scaleOf(t);
  const shares = 'shares' in scale ? scale.shares : [1];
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
  yLines: string[][];
  xWidths: number[];
  strip: string;
  // The type sizes this layout was made with: row, column and strip labels, and the numbers in the cells.
  label: number;
  num: number;
  stripH: number;
};

const refusedWord = (word: string) =>
  `The heatmap doesn't fit this slot: the word "${word}" is wider than the room for row names. Use a shorter word or a wider slot.`;
const refusedLines = (name: string) =>
  `The heatmap doesn't fit this slot: the row name "${name}" needs more than two lines. Use a shorter name or a wider slot.`;

export type HeatRefusal = { refused: string };

// The largest sizes the slot takes. Whether the cells write their numbers (all, or the highest alone) is decided at today's
// smallest size, and a larger size is taken only where that stays the same and no column label is lost, so no picture
// loses its numbers or its labels by growing.
export function layoutHeat(
  data: HeatmapData,
  width: number,
  height: number,
  family: string,
  numbers = true,
): HeatLayout | HeatRefusal | undefined {
  const base = layoutHeatAt(data, width, height, family, numbers, TEXT, TEXT);
  if (base === undefined || 'refused' in base) return base;
  const same = (l: HeatLayout | HeatRefusal | undefined): l is HeatLayout =>
    l !== undefined &&
    !('refused' in l) &&
    l.numberInside === base.numberInside &&
    l.peakInside === base.peakInside &&
    l.shown.size >= base.shown.size;
  for (const label of LABEL_SIZES) {
    if (!same(layoutHeatAt(data, width, height, family, numbers, label, TEXT))) continue;
    for (const num of NUMBER_SIZES) {
      if (num > label + NUMBER_OVER) continue;
      const found = layoutHeatAt(data, width, height, family, numbers, label, num);
      if (same(found)) return found;
    }
  }
  return base;
}

function layoutHeatAt(
  data: HeatmapData,
  width: number,
  height: number,
  family: string,
  numbers: boolean,
  label: number,
  num: number,
): HeatLayout | HeatRefusal | undefined {
  const STRIP = stripOf(label);
  const { say, plain } = wordsFor(data);
  // Row names take at most 40% of the width and at most two lines, broken only between words.
  const room = width * 0.4 - SIDE - 16;
  const yLines: string[][] = [];
  for (const name of data.y) {
    const wrapped = wrapWords(name, family, label, 500, room);
    if ('tooWide' in wrapped) return { refused: refusedWord(wrapped.tooWide) };
    if (wrapped.lines.length > 2) return { refused: refusedLines(name) };
    yLines.push(wrapped.lines);
  }
  const widestY = Math.max(...yLines.flat().map((l) => textWidth(l, family, label, 500)));
  const left = SIDE + widestY + 16;
  const cw = (width - left - SIDE) / data.x.length;
  const ch = (height - STRIP - bottomOf(label)) / data.y.length;
  const mostLines = Math.max(...yLines.map((l) => l.length));
  if (cw < 12 || ch < label * 1.25 * mostLines) return undefined;
  const xWidths = data.x.map((l) => textWidth(l, family, label, 500));
  const widestX = Math.max(...xWidths);
  // The first and the last label line up with the outer edge of their own column when wider than it, so the ones between are
  // chosen with that much room taken off.
  const reach = Math.max(0, widestX - cw);
  const shown = shownLabels(data.x.length, (data.x.length - 1) * cw - reach, widestX);
  const peak = peakOf(data.values);
  const strip = peak
    ? `${data.peak ?? 'Highest'}: ${say(data.values[peak.row]![peak.col]!)}, ${data.x[peak.col]}, ${data.y[peak.row]}`
    : 'No values';
  if (textWidth(strip, family, label, 600) > width - 2 * SIDE) return undefined;
  const widest = Math.max(...allValues(data).map((v) => textWidth(plain(v), family, num, 700)), 0);
  return {
    left,
    cw,
    ch,
    shown,
    xWidths,
    yLines,
    gap: gapFor(cw),
    numberInside: numbers && widest + 8 <= cw - gapFor(cw) && ch >= num * 1.4,
    peakInside:
      numbers &&
      peak !== undefined &&
      textWidth(plain(data.values[peak.row]![peak.col]!), family, num, 700) + 8 <=
        cw - gapFor(cw) &&
      ch >= num * 1.4,
    strip,
    label,
    num,
    stripH: STRIP,
  };
}

// A label sits under the middle of its column; the first and the last, when wider than their column, line up with its outer
// edge instead.
function xPlace(col: number, count: number, layout: HeatLayout, width: number) {
  const w = layout.xWidths[col]!;
  const { left, cw } = layout;
  if (w > cw && col === 0) return { left: left, transform: 'none' };
  if (w > cw && col === count - 1) return { left: left + count * cw - w, transform: 'none' };
  return {
    left: Math.min(Math.max(left + col * cw + cw / 2, w / 2 + 4), width - w / 2 - 4),
    transform: 'translateX(-50%)',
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
  const gridTop = layout.stripH;
  const { label: LABEL, num: NUM } = layout;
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
      {data.y.map((_, row) => (
        <span
          key={`y${row}`}
          data-ylabel={row}
          style={{
            position: 'absolute',
            left: SIDE,
            top: gridTop + row * ch,
            height: ch,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            fontSize: LABEL,
            fontWeight: 500,
            lineHeight: 1.25,
            color: t.ink,
            whiteSpace: 'nowrap',
          }}
        >
          {layout.yLines[row]!.map((line, k) => (
            <span key={k} style={{ display: 'block' }}>
              {line}
            </span>
          ))}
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
              ...xPlace(col, data.x.length, layout, width),
              fontSize: LABEL,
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
          height: layout.stripH,
          display: 'flex',
          alignItems: 'center',
          fontSize: LABEL,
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
                fontSize: NUM,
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
  const t = useDrawTokens(ref, surface);
  const fonts = usePictureFonts(t, textsOf(data), [500, 600, 700]);
  const scale = t ? scaleOf(t) : undefined;
  const made =
    t && scale && 'shares' in scale && fonts.state === 'ready'
      ? layoutHeat(data, width, height, t.fontBody, scale.numbers)
      : undefined;
  const layout = made && !('refused' in made) ? made : undefined;
  const refused =
    scale && 'refused' in scale
      ? scale.refused
      : made && 'refused' in made
        ? made.refused
        : REFUSED;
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
        <div data-drawing="failed" data-drawing-error={refused} style={{ width, height }} />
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
      // A row of any length is read, so a wrong one gets the words below, not "at least 1 item".
      values: c.list(1, 10, c.list(0, 1000, c.nullable(c.number()))),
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
