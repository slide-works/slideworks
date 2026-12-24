import { useRef } from 'react';
import { useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import {
  VISUALLY_HIDDEN,
  quietColour,
  spreadHeights,
  textWidth,
  wrapText,
  writeChanges,
  type WrittenChanges,
} from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

type Row = { label: string; from: number; to: number; highlight?: boolean };
export type SlopeData = { from: string; to: string; unit?: string; rows: Row[] };

const HEAD = 56;
const DOT = 10;
const GAP = 28;
const NUMBER_GAP = 14;
// The picture's side margin: the same as before-after, line and stacked.
const SIDE = 24;
// The least length of a line between the two columns that still reads as a slope.
const MIN_SPAN = 160;
const LINE = 1.25;
const AIR = 6;
// Type sizes, largest first: eight ordinary names in the narrow slots take the smaller ones, never under 22 (the page's floor is 20).
const SIZES = [
  { name: 28, value: 32 },
  { name: 26, value: 28 },
  { name: 24, value: 26 },
  { name: 22, value: 24 },
] as const;

const pairsOf = (rows: Row[]) => rows.map((r) => ({ before: r.from, after: r.to }));

const wordsOf = ({ from, to, unit, rows }: SlopeData) => {
  const w = writeChanges(pairsOf(rows), unit);
  const marked = rows.filter((r) => r.highlight === true);
  return [
    marked.length > 0 ? `${marked.map((r) => r.label).join(', ')} is the line to read.` : undefined,
    ...rows.map((r, i) => `${r.label}: ${w.before[i]} at ${from}, ${w.after[i]} at ${to}.`),
  ]
    .filter((part) => part !== undefined)
    .join(' ');
};

// Every string the picture draws, so its fonts are there before anything is measured.
const textsOf = (data: SlopeData): string[] => {
  const w = writeChanges(pairsOf(data.rows), data.unit);
  return [data.from, data.to, ...data.rows.map((r) => r.label), ...w.before, ...w.after];
};

export type SlopeLayout = {
  size: (typeof SIZES)[number];
  written: WrittenChanges;
  xL: number;
  xR: number;
  headings: 'centred' | 'outward';
  lines: { from: string[][]; to: string[][] };
  dotsAt: { from: number[]; to: number[] };
  labelsAt: { from: number[]; to: number[] };
  heights: { from: number[]; to: number[] };
  // Where the two thin guide lines end: the same distance under the lowest dot as they start above the first.
  guideBottom: number;
};

export const REFUSED =
  "The slope picture doesn't fit this slot: shorten the row names or the two headings, use fewer rows, or put it in a wider slot.";

// Places the picture by measuring it: the largest type at which both columns of names fit beside the lines, the headings stay
// apart and every name has its own place. Gives undefined when no type size does, so the picture is refused.
// The lowest dot stands this far above the bottom edge, so the lowest name has about the air the first has under the headings
// (SW-1659). Where that room is needed, today's 20 px is taken instead, so nothing that fits today is refused or set smaller.
const ROOMY = 40;
const TIGHT = 20;
export function layoutSlope(
  data: SlopeData,
  width: number,
  height: number,
  family: string,
): SlopeLayout | undefined {
  const tight = layoutSlopeAt(data, width, height, family, TIGHT);
  const roomy = layoutSlopeAt(data, width, height, family, ROOMY);
  if (tight === undefined) return roomy?.layout;
  if (
    roomy !== undefined &&
    roomy.layout.size.name >= tight.layout.size.name &&
    roomy.wrapped <= tight.wrapped
  )
    return roomy.layout;
  return tight.layout;
}

function layoutSlopeAt(
  data: SlopeData,
  width: number,
  height: number,
  family: string,
  air: number,
): { layout: SlopeLayout; wrapped: number } | undefined {
  const { rows } = data;
  const written = writeChanges(pairsOf(rows), data.unit);
  const weightOf = (r: Row) => (r.highlight === true ? 700 : 500);
  const all = rows.flatMap((r) => [r.from, r.to]);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const top = HEAD + 20;
  const bottom = height - air;
  const yOf = (v: number) =>
    high === low ? (top + bottom) / 2 : top + ((high - v) / (high - low)) * (bottom - top);
  // Of the type sizes at which everything fits, the one that wraps the fewest names (smaller sizes are allowed for that), the largest among equals.
  const found: { layout: SlopeLayout; wrapped: number }[] = [];
  for (const size of SIZES) {
    const numberW = (side: 'from' | 'to', i: number) =>
      textWidth(side === 'from' ? written.before[i]! : written.after[i]!, family, size.value, 700);
    const natural = (side: 'from' | 'to') =>
      Math.max(
        ...rows.map(
          (r, i) =>
            textWidth(r.label, family, size.name, weightOf(r)) + NUMBER_GAP + numberW(side, i),
        ),
      ) + 2;
    const total = width - 2 * SIDE - 2 * GAP - MIN_SPAN;
    const nL = natural('from');
    const nR = natural('to');
    const leftW = Math.min(nL, Math.max(total / 2, total - nR));
    const rightW = Math.min(nR, Math.max(total / 2, total - nL));
    if (leftW < 60 || rightW < 60) continue;
    const lines = (side: 'from' | 'to', room: number) =>
      rows.map((r, i) =>
        wrapText(
          r.label,
          family,
          size.name,
          weightOf(r),
          Math.max(40, room - NUMBER_GAP - numberW(side, i)),
        ),
      );
    const left = lines('from', leftW);
    const right = lines('to', rightW);
    const lineFits = (side: 'from' | 'to', ls: string[][], room: number) =>
      ls.every((l, i) =>
        l.every(
          (text) =>
            textWidth(text, family, size.name, weightOf(rows[i]!)) <=
            room - NUMBER_GAP - numberW(side, i) + 1,
        ),
      );
    if (!lineFits('from', left, leftW) || !lineFits('to', right, rightW)) continue;
    // The headings: centred over their columns when they fit and keep apart, else the left one ends at its column and the right one starts at its.
    const headFrom = textWidth(data.from, family, size.name, 600);
    const headTo = textWidth(data.to, family, size.name, 600);
    let xL = SIDE + leftW + GAP;
    let xR = width - SIDE - rightW - GAP;
    xL = Math.max(xL, SIDE + headFrom / 2);
    xR = Math.min(xR, width - SIDE - headTo / 2);
    let headings: SlopeLayout['headings'] = 'centred';
    if (xR - xL < MIN_SPAN || xR - xL < (headFrom + headTo) / 2 + 24) {
      headings = 'outward';
      xL = Math.max(SIDE + leftW + GAP, SIDE + headFrom - DOT);
      xR = Math.min(width - SIDE - rightW - GAP, width - SIDE - headTo + DOT);
      if (xR - xL < MIN_SPAN || xR - xL < 2 * DOT + 24) continue;
    }
    const heightOf = (ls: string[]) => Math.max(ls.length * size.name * LINE, size.value * LINE);
    const place = (ls: string[][], side: 'from' | 'to') => {
      const heights = ls.map(heightOf);
      const dots = rows.map((r) => yOf(r[side]));
      const at = spreadHeights(dots, heights, AIR, { top: HEAD + 2, bottom: height - (air - 18) });
      const ok = at.every(
        (y, i) =>
          y + heights[i]! / 2 <= height - (air - 18) + 0.5 && y - heights[i]! / 2 >= HEAD + 2 - 0.5,
      );
      return { heights, dots, at, ok };
    };
    const pl = place(left, 'from');
    const pr = place(right, 'to');
    if (!pl.ok || !pr.ok) continue;
    found.push({
      wrapped: [...left, ...right].filter((l) => l.length > 1).length,
      layout: {
        size,
        written,
        xL,
        xR,
        headings,
        lines: { from: left, to: right },
        dotsAt: { from: pl.dots, to: pr.dots },
        labelsAt: { from: pl.at, to: pr.at },
        heights: { from: pl.heights, to: pr.heights },
        guideBottom: height - (air - 20),
      },
    });
  }
  return found.sort((a, b) => a.wrapped - b.wrapped)[0];
}

function Rows({
  data,
  width,
  height,
  layout,
  t,
}: {
  data: SlopeData;
  width: number;
  height: number;
  layout: SlopeLayout;
  t: DrawTokens;
}) {
  const { rows } = data;
  const { size, written, xL, xR } = layout;
  const order = [...rows.keys()].sort(
    (a, b) => Number(rows[a]!.highlight === true) - Number(rows[b]!.highlight === true),
  );
  const colour = (r: Row) => (r.highlight === true ? t.accent : quietColour(t, 1));
  const label = (r: Row, i: number, side: 'from' | 'to') => {
    const lead = r.highlight === true;
    const y = layout.labelsAt[side][i]!;
    const h = layout.heights[side][i]!;
    const number = (
      <span
        data-value={side}
        style={{
          fontSize: size.value,
          fontWeight: lead ? 700 : 600,
          lineHeight: LINE,
          color: lead ? t.accent : t.ink,
          whiteSpace: 'nowrap',
        }}
      >
        {side === 'from' ? written.before[i] : written.after[i]}
      </span>
    );
    const name = (
      <span
        data-name
        style={{
          fontSize: size.name,
          fontWeight: lead ? 700 : 500,
          lineHeight: LINE,
          color: lead ? t.accent : t.ink,
          textAlign: side === 'from' ? 'right' : 'left',
        }}
      >
        {layout.lines[side][i]!.map((line, n) => (
          <span key={n} style={{ display: 'block', whiteSpace: 'nowrap' }}>
            {line}
          </span>
        ))}
      </span>
    );
    return (
      <div
        key={`${side}${i}`}
        data-row={i}
        data-side={side}
        style={{
          position: 'absolute',
          top: y - h / 2,
          height: h,
          display: 'flex',
          alignItems: 'center',
          gap: NUMBER_GAP,
          ...(side === 'from'
            ? { right: width - xL + GAP, justifyContent: 'flex-end' }
            : { left: xR + GAP }),
        }}
      >
        {side === 'from' ? (
          <>
            {name}
            {number}
          </>
        ) : (
          <>
            {number}
            {name}
          </>
        )}
      </div>
    );
  };
  return (
    <>
      <svg
        width={width}
        height={height}
        style={{ position: 'absolute', left: 0, top: 0 }}
        aria-hidden="true"
      >
        {[xL, xR].map((x) => (
          <line
            key={x}
            x1={x}
            x2={x}
            y1={HEAD}
            y2={layout.guideBottom}
            stroke={t.grid}
            strokeWidth={2}
          />
        ))}
        {order.map((i) => {
          const r = rows[i]!;
          const lead = r.highlight === true;
          const a = layout.dotsAt.from[i]!;
          const b = layout.dotsAt.to[i]!;
          return (
            <g key={i} data-slope={i} data-lead={lead}>
              {[
                [xL - GAP + 6, a, layout.labelsAt.from[i]!],
                [xR + GAP - 6, b, layout.labelsAt.to[i]!],
              ].map(([x, dot, at], n) =>
                Math.abs(dot! - at!) > 4 ? (
                  <path
                    key={n}
                    d={`M ${x! + (n === 0 ? GAP - 6 : -(GAP - 6))} ${dot} L ${x} ${at}`}
                    stroke={quietColour(t, 1)}
                    strokeWidth={2}
                    fill="none"
                    data-leader={n === 0 ? 'from' : 'to'}
                    data-row={i}
                  />
                ) : null,
              )}
              <line
                x1={xL}
                y1={a}
                x2={xR}
                y2={b}
                stroke={colour(r)}
                strokeWidth={lead ? 7 : 4}
                strokeLinecap="round"
                data-line
              />
              <circle
                cx={xL}
                cy={a}
                r={lead ? DOT + 2 : DOT - 2}
                fill={colour(r)}
                stroke={t.card}
                strokeWidth={4}
              />
              <circle
                cx={xR}
                cy={b}
                r={lead ? DOT + 2 : DOT - 2}
                fill={colour(r)}
                stroke={t.card}
                strokeWidth={4}
              />
            </g>
          );
        })}
      </svg>
      {[
        { x: xL, text: data.from, side: 'from' },
        { x: xR, text: data.to, side: 'to' },
      ].map(({ x, text, side }) => (
        <span
          key={side}
          data-heading={side}
          style={{
            position: 'absolute',
            top: 0,
            height: HEAD,
            display: 'flex',
            alignItems: 'center',
            fontSize: size.name,
            fontWeight: 600,
            lineHeight: LINE,
            color: t.muted,
            whiteSpace: 'nowrap',
            ...(layout.headings === 'centred'
              ? { left: x, transform: 'translateX(-50%)' }
              : side === 'from'
                ? { right: width - (x + DOT) }
                : { left: x - DOT }),
          }}
        >
          {text}
        </span>
      ))}
      {order.flatMap((i) => [label(rows[i]!, i, 'from'), label(rows[i]!, i, 'to')])}
    </>
  );
}

function Draw({ data, width, height, tone }: DrawProps<SlopeData>) {
  const ref = useRef<HTMLElement>(null);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [500, 600, 700]);
  const layout =
    t && fonts.state === 'ready' ? layoutSlope(data, width, height, t.fontBody) : undefined;
  return (
    <figure
      ref={ref}
      aria-label={`Change from ${data.from} to ${data.to}, ${data.rows.length} rows`}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {t && layout ? (
        <Rows data={data} width={width} height={height} layout={layout} t={t} />
      ) : t && fonts.state === 'ready' ? (
        <div data-drawing="failed" data-drawing-error={REFUSED} style={{ width, height }} />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{wordsOf(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<SlopeData> = {
  name: 'slope',
  check(data, c) {
    const rule = c.object({
      from: c.text(16),
      to: c.text(16),
      unit: c.optional(c.text(8)),
      rows: c.list(
        2,
        8,
        c.object({
          label: c.text(24),
          from: c.number(),
          to: c.number(),
          highlight: c.optional(c.bool),
        }),
      ),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    if (read.rows.filter((r) => r.highlight === true).length > 1)
      c.fail('data.rows', 'at most one row can be highlighted');
    return c.ok() ? read : undefined;
  },
  Draw,
};
