import { useRef } from 'react';
import { nearestPassing } from '../../templates/editor/contrast';
import { fontOf, useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import { verdictOf } from './before-after';
import { VISUALLY_HIDDEN, cleanNumber, quietColour, textWidth, writeChanges } from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';
import { wrapWords } from './wordWrap';

export type WaterfallData = {
  start: { label: string; value: number };
  steps: { label: string; change: number }[];
  end: { label: string };
  unit?: string;
  better: 'up' | 'down';
};

export const REFUSED =
  "The waterfall doesn't fit this slot: use fewer steps, shorter names or a wider slot.";

export type Refusal = { refused: string };
const refusedWord = (word: string, steps: number | undefined) =>
  `The waterfall doesn't fit this slot: the word "${word}" is wider than its column. Use fewer steps${steps === undefined ? '' : ` (${steps} or fewer here)`}, a shorter word or a wider slot.`;
const refusedLines = (name: string) =>
  `The waterfall doesn't fit this slot: the name "${name}" needs more than two lines. Use fewer steps, a shorter name or a wider slot.`;
const refusedNumber = (text: string) =>
  `The waterfall doesn't fit this slot: the number "${text}" has no room. Use a shorter unit or fewer steps, or put it in a wider slot.`;

const SIDE = 24;
// Type sizes, largest first (SW-1659): a slot that cannot hold the first takes the next, never under today's 20 / 22.
// Everything that depends on the size (line height, label box, the room above and below the columns) is written beside it.
export const SIZES = [
  { name: 28, nameLine: 34, value: 30, valueH: 38 },
  { name: 26, nameLine: 31, value: 28, valueH: 35 },
  { name: 24, nameLine: 29, value: 26, valueH: 33 },
  { name: 22, nameLine: 26, value: 24, valueH: 30 },
  { name: 20, nameLine: 24, value: 22, valueH: 28 },
] as const;
export type Size = (typeof SIZES)[number];
// A name set in one line at a smaller size is preferred to two lines at a larger one only while the size stays this big.
const ONE_LINE_FLOOR = 24;
const AIR = 6;
const MIN_BAR = 4;
const RADIUS = 6;
// The least air between two texts that stand next to each other on one line (names under neighbouring columns, value labels).
const APART = 20;
const BAR_SHARE = 0.66;

// The whole chain as it is written (SW-1669): one unit and one number of decimals for the picture, each change the
// difference of the two totals as written, its sign and verdict from that. `totals[0]` is the start, `totals[n]` the end.
export type Chain = {
  totals: number[];
  totalText: string[];
  totalUnitText: string[];
  changeText: string[];
  changeUnitText: string[];
  sign: (-1 | 0 | 1)[];
  verdict: ('good' | 'bad' | 'none')[];
  decimals: number;
};

export function chainOf(data: WaterfallData): Chain {
  const totals = [data.start.value];
  for (const step of data.steps) totals.push(cleanNumber(totals[totals.length - 1]! + step.change));
  const pairs = data.steps.map((_, i) => ({ before: totals[i]!, after: totals[i + 1]! }));
  const plain = writeChanges(pairs);
  const withUnit = writeChanges(pairs, data.unit);
  return {
    totals,
    totalText: [plain.before[0]!, ...plain.after],
    totalUnitText: [withUnit.before[0]!, ...withUnit.after],
    changeText: plain.change,
    changeUnitText: withUnit.change,
    sign: plain.sign,
    verdict: plain.sign.map((s) => verdictOf(s, data.better)),
    decimals: plain.decimals,
  };
}

const WORDS = { none: 'no change', good: 'better', bad: 'worse' } as const;

const wordsOf = (data: WaterfallData, chain: Chain) => {
  const n = data.steps.length;
  const parts = [`${data.start.label}: ${chain.totalUnitText[0]}.`];
  data.steps.forEach((s, i) =>
    parts.push(
      `${s.label}: ${chain.changeUnitText[i]} (${WORDS[chain.verdict[i]!]}), total ${chain.totalUnitText[i + 1]}.`,
    ),
  );
  parts.push(`${data.end.label}: ${chain.totalUnitText[n]}.`);
  return parts.join(' ');
};

const textsOf = (data: WaterfallData) => {
  const chain = chainOf(data);
  return [
    data.start.label,
    ...data.steps.map((s) => s.label),
    data.end.label,
    ...chain.totalUnitText,
    ...chain.changeText.flatMap((t) => [t, t.replace(/^\+/, '')]),
    '+0123456789,.−KMB ',
  ];
};

type Rect = { x: number; y: number; w: number; h: number };
const hits = (a: Rect, b: Rect, pad: number, padX = pad) =>
  a.x < b.x + b.w + padX &&
  b.x < a.x + a.w + padX &&
  a.y < b.y + b.h + pad &&
  b.y < a.y + a.h + pad;

type Column = {
  kind: 'start' | 'step' | 'end';
  index: number;
  x: number;
  w: number;
  top: number;
  bottom: number;
  fill: string;
  verdict: 'good' | 'bad' | 'none';
  value: string;
  valueColour: string;
  valueWidth: number;
  valueWeight: number;
  valueRect: Rect;
  lines: string[];
  lineWidths: number[];
};

export type WaterfallLayout = {
  columns: Column[];
  joins: { x1: number; x2: number; y: number }[];
  base: number;
  namesTop: number;
  pitch: number;
  size: Size;
};

// (Unlike colourShared's readable, this one refuses when no colour reads.) Text colours of the changes: the good and bad colours, moved to the nearest that reads at 4.5:1 on the card.
export function readableOrThrow(colour: string, card: string): string {
  const found = nearestPassing(colour, card, 4.5);
  if (found === null) throw new Error(`no colour near ${colour} reads on ${card}`);
  return found;
}

// Every colour the picture draws with: shapes at 1.5:1 or more on the card, the texts of the changes at 4.5:1 or more.
export function coloursOf(t: DrawTokens) {
  return {
    start: quietColour(t, 0),
    end: t.accent,
    good: t.good,
    bad: t.bad,
    none: quietColour(t, 1),
    line: quietColour(t, 1),
    goodText: readableOrThrow(t.good, t.card),
    badText: readableOrThrow(t.bad, t.card),
    noneText: t.muted,
    valueText: t.ink,
    nameText: t.muted,
  };
}

// The largest type size at which everything fits; a name that fits in one line at a size of 24 or more beats two lines at a
// larger size. Gives what the smallest size gives (its refusal, or undefined) when none fits.
export function layoutWaterfall(
  data: WaterfallData,
  width: number,
  height: number,
  t: DrawTokens,
): WaterfallLayout | Refusal | undefined {
  const fits: WaterfallLayout[] = [];
  let last: WaterfallLayout | Refusal | undefined;
  for (const size of SIZES) {
    last = layoutAt(data, width, height, t, size);
    if (last && !('refused' in last)) fits.push(last);
  }
  const first = fits[0];
  if (first === undefined) return last;
  const lines = (l: WaterfallLayout) => Math.max(...l.columns.map((c) => c.lines.length));
  if (lines(first) > 1) {
    const single = fits.find((l) => l.size.name >= ONE_LINE_FLOOR && lines(l) === 1);
    if (single) return single;
  }
  return first;
}

function layoutAt(
  data: WaterfallData,
  width: number,
  height: number,
  t: DrawTokens,
  size: Size,
): WaterfallLayout | Refusal | undefined {
  const NAME_SIZE = size.name;
  const NAME_LINE_PX = size.nameLine;
  const VALUE_SIZE = size.value;
  const VALUE_H = size.valueH;
  const TOP = VALUE_H + 16;
  const BELOW_ZERO_ROOM = VALUE_H + 8;
  const chain = chainOf(data);
  const n = data.steps.length + 2;
  const pitch = (width - 2 * SIDE) / n;
  const barW = Math.round(pitch * BAR_SHARE);
  const names = [data.start.label, ...data.steps.map((s) => s.label), data.end.label];
  const nameWidth = pitch - APART;
  const wrapped: string[][] = [];
  for (const name of names) {
    const result = wrapWords(name, t.fontBody, NAME_SIZE, 500, nameWidth);
    if ('tooWide' in result) {
      // The most steps at which this word still fits its column with the air between neighbours.
      const room =
        Math.floor(
          (width - 2 * SIDE) / (textWidth(result.tooWide, t.fontBody, NAME_SIZE, 500) + APART),
        ) - 2;
      return { refused: refusedWord(result.tooWide, room >= 1 ? room : undefined) };
    }
    if (result.lines.length > 2) return { refused: refusedLines(name) };
    wrapped.push(result.lines);
  }
  const nameLines = Math.max(...wrapped.map((l) => l.length));
  const lo = Math.min(0, ...chain.totals);
  const hiRaw = Math.max(0, ...chain.totals);
  const hi = hiRaw === lo ? lo + 1 : hiRaw;
  const reserve = lo < 0 ? BELOW_ZERO_ROOM : 0;
  const namesBlock = 12 + nameLines * NAME_LINE_PX + 10;
  const bottom = height - namesBlock - reserve;
  const scale = (bottom - TOP) / (hi - lo);
  if (scale <= 0 || bottom - TOP < 120) return undefined;
  const y = (v: number) => bottom - (v - lo) * scale;
  const base = y(0);
  const namesTop = bottom + reserve + 12;

  const colours = coloursOf(t);
  const columns: Column[] = names.map((_, i) => {
    const kind = i === 0 ? 'start' : i === n - 1 ? 'end' : 'step';
    const x = SIDE + i * pitch + (pitch - barW) / 2;
    let a: number;
    let b: number;
    let verdict: Column['verdict'] = 'none';
    if (kind === 'step') {
      a = y(chain.totals[i - 1]!);
      b = y(chain.totals[i]!);
      verdict = chain.verdict[i - 1]!;
    } else {
      a = base;
      b = y(chain.totals[kind === 'start' ? 0 : n - 2]!);
    }
    let top = Math.min(a, b);
    let bot = Math.max(a, b);
    if (bot - top < MIN_BAR) {
      const grow = (MIN_BAR - (bot - top)) / 2;
      top -= grow;
      bot += grow;
    }
    const fill = kind === 'step' ? colours[verdict] : colours[kind];
    const text =
      kind === 'step'
        ? chain.changeText[i - 1]!
        : chain.totalUnitText[kind === 'start' ? 0 : n - 2]!;
    const valueColour = kind === 'step' ? colours[`${verdict}Text` as const] : colours.valueText;
    const weight = 700;
    const valueWidth = textWidth(text, t.fontBody, VALUE_SIZE, weight);
    const lines = wrapped[i]!;
    return {
      kind,
      index: i,
      x,
      w: barW,
      top,
      bottom: bot,
      fill,
      verdict,
      value: text,
      valueColour,
      valueWidth,
      valueWeight: weight,
      valueRect: { x: 0, y: 0, w: valueWidth, h: VALUE_H },
      lines,
      lineWidths: lines.map((l) => textWidth(l, t.fontBody, NAME_SIZE, 500)),
    };
  });

  const joins = columns.slice(0, -1).map((c, i) => {
    const level = i === 0 ? y(chain.totals[0]!) : y(chain.totals[i]!);
    return { x1: c.x + c.w, x2: columns[i + 1]!.x, y: level };
  });

  // Obstacles a value must keep clear of: every column, every joining line, the base line and every name.
  const obstacles: { rect: Rect; owner: number }[] = [
    ...columns.map((c) => ({
      rect: { x: c.x, y: c.top, w: c.w, h: c.bottom - c.top },
      owner: c.index,
    })),
    ...joins.map((j) => ({ rect: { x: j.x1, y: j.y - 1, w: j.x2 - j.x1, h: 2 }, owner: -1 })),
    { rect: { x: SIDE, y: base - 1, w: width - 2 * SIDE, h: 2 }, owner: -1 },
    ...columns.flatMap((c) =>
      c.lines.map((_, k) => ({
        rect: {
          x: SIDE + c.index * pitch + (pitch - c.lineWidths[k]!) / 2,
          y: namesTop + k * NAME_LINE_PX,
          w: c.lineWidths[k]!,
          h: NAME_LINE_PX,
        },
        owner: -1,
      })),
    ),
  ];
  const placed: Rect[] = [];
  const place = (c: Column) => {
    const natural =
      c.kind === 'step'
        ? data.steps[c.index - 1]!.change < 0
          ? 'below'
          : 'above'
        : chain.totals[c.kind === 'start' ? 0 : n - 2]! < 0
          ? 'below'
          : 'above';
    const sides = natural === 'above' ? ['above', 'below'] : ['below', 'above'];
    const left = SIDE + c.index * pitch + pitch / 2 - c.valueWidth / 2;
    const found = sides
      .map((side) => ({
        x: left,
        y: side === 'above' ? c.top - AIR - VALUE_H : c.bottom + AIR,
        w: c.valueWidth,
        h: VALUE_H,
      }))
      .find(
        (r) =>
          r.x >= 0 &&
          r.x + r.w <= width &&
          r.y >= 0 &&
          r.y + r.h <= height &&
          obstacles.every((o) => o.owner === c.index || !hits(r, o.rect, 3)) &&
          placed.every((p) => !hits(r, p, 6, APART)),
      );
    if (!found) return false;
    c.valueRect = found;
    placed.push(found);
    return true;
  };
  // The totals are placed first, so a change whose label stands too near one moves to its other side.
  const order = [
    ...columns.filter((c) => c.kind !== 'step'),
    ...columns.filter((c) => c.kind === 'step'),
  ];
  for (const c of order) if (!place(c)) return { refused: refusedNumber(c.value) };
  return { columns, joins, base, namesTop, pitch, size };
}

function Bars({
  width,
  height,
  layout,
  t,
}: {
  width: number;
  height: number;
  layout: WaterfallLayout;
  t: DrawTokens;
}) {
  const line = coloursOf(t).line;
  return (
    <>
      <svg
        width={width}
        height={height}
        style={{ position: 'absolute', left: 0, top: 0 }}
        aria-hidden="true"
      >
        <line
          data-base
          x1={SIDE}
          x2={width - SIDE}
          y1={layout.base}
          y2={layout.base}
          stroke={line}
          strokeWidth={2}
        />
        {layout.joins.map((j, i) => (
          <line
            key={`j${i}`}
            data-join={i}
            x1={j.x1}
            x2={j.x2}
            y1={j.y}
            y2={j.y}
            stroke={line}
            strokeWidth={2}
          />
        ))}
        {layout.columns.map((c) => (
          <rect
            key={c.index}
            data-bar={c.index}
            data-kind={c.kind}
            data-verdict={c.verdict}
            x={c.x}
            y={c.top}
            width={c.w}
            height={c.bottom - c.top}
            rx={RADIUS}
            fill={c.fill}
          />
        ))}
      </svg>
      {layout.columns.map((c) => (
        <span
          key={`v${c.index}`}
          data-value={c.index}
          style={{
            position: 'absolute',
            left: c.valueRect.x,
            top: c.valueRect.y,
            width: c.valueRect.w,
            height: layout.size.valueH,
            fontSize: layout.size.value,
            fontWeight: c.valueWeight,
            lineHeight: 1.25,
            color: c.valueColour,
            whiteSpace: 'nowrap',
          }}
        >
          {c.value}
        </span>
      ))}
      {layout.columns.map((c) => (
        <span
          key={`n${c.index}`}
          data-name={c.index}
          style={{
            position: 'absolute',
            left: SIDE + c.index * layout.pitch,
            width: layout.pitch,
            top: layout.namesTop,
            textAlign: 'center',
            fontSize: layout.size.name,
            fontWeight: 500,
            lineHeight: `${layout.size.nameLine}px`,
            color: coloursOf(t).nameText,
          }}
        >
          {c.lines.map((l, k) => (
            <span key={k} style={{ display: 'block', whiteSpace: 'nowrap' }}>
              {l}
            </span>
          ))}
        </span>
      ))}
    </>
  );
}

function Draw({ data, width, height, tone: surface }: DrawProps<WaterfallData>) {
  const ref = useRef<HTMLElement>(null);
  const t = useDrawTokens(ref, surface);
  const fonts = usePictureFonts(t, textsOf(data), [500, 700]);
  const chain = chainOf(data);
  const result = t && fonts.state === 'ready' ? layoutWaterfall(data, width, height, t) : undefined;
  const layout = result && !('refused' in result) ? result : undefined;
  const refused = result && 'refused' in result ? result.refused : REFUSED;
  return (
    <figure
      ref={ref}
      aria-label={`Waterfall, ${data.steps.length} changes from ${chain.totalUnitText[0]} to ${chain.totalUnitText[data.steps.length]}`}
      className="m-0"
      style={{ width, height, position: 'relative', ...(t ? fontOf(t) : {}) }}
    >
      {t && layout ? (
        <Bars width={width} height={height} layout={layout} t={t} />
      ) : t && fonts.state === 'ready' ? (
        <div data-drawing="failed" data-drawing-error={refused} style={{ width, height }} />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{wordsOf(data, chain)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<WaterfallData> = {
  name: 'waterfall',
  check(data, c) {
    const rule = c.object({
      start: c.object({ label: c.text(20), value: c.number() }),
      steps: c.list(1, 8, c.object({ label: c.text(20), change: c.number() })),
      end: c.object({ label: c.text(20) }),
      unit: c.optional(c.text(8)),
      better: c.oneOf(['up', 'down'] as const),
    });
    const read = c.run(rule, data);
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};
