import { useId, useMemo, useRef } from 'react';
import { fontOf, useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import { nearestPassing } from '../../templates/editor/contrast';
import type { Ticks } from '../../slides/charts/scale';
import type { DrawProps, PictureKind } from '../types';
import {
  MINUS,
  VISUALLY_HIDDEN,
  cleanNumber,
  quietColour,
  textWidth,
  ticksFor,
  wrapText,
  writeChanges,
} from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

type Panel = { name: string; values: number[]; highlight?: boolean };
export type MultiplesData = { x: string[]; panels: Panel[]; unit?: string; average?: boolean };

const SIDE = 24;
const EDGE = 10;
const GAP_X = 32;
const GAP_Y = 20;
const LINE = 1.25;
// Room above the data range for the end dot, below the baseline for its overhang.
const DOT_ROOM = 11;
const HEAD_GAP = 8;
const AXIS_GAP = 14;
const NAME_GAP = 12;
const MAX_NAME_LINES = 3;
const MIN_PLOT_H = 64;
const MIN_PLOT_W = 120;
const FADE = 0.3;
// The average line must stand this far from a panel's own line somewhere, or "Average" has nothing to name there.
const TELLS_APART = 8;
// How far "Average" keeps from a line (and from the end dot, which is bigger than it looks).
const CLEAR_OF_LINE = 13;
// Type sizes, largest first (the page's floor is 20; nothing here is smaller than 22).
const SIZES = [
  { name: 26, value: 30, axis: 22 },
  { name: 24, value: 28, axis: 22 },
  { name: 22, value: 26, axis: 22 },
] as const;
const AVERAGE = 'Average';
const CURRENCIES = new Set(['$', '€', '£', '¥', '฿']);

export const meanOf = (panels: readonly Panel[], i: number): number =>
  cleanNumber(panels.reduce((sum, p) => sum + p.values[i]!, 0) / panels.length);

export const averageOf = (data: MultiplesData): number[] =>
  data.x.map((_, i) => meanOf(data.panels, i));

// One set of ticks for the whole picture: the scale of every panel, so equal values stand equally high everywhere.
export const scaleOf = (data: MultiplesData): Ticks =>
  ticksFor(
    data.panels.flatMap((p) => p.values),
    4,
    true,
  );

// Every number of the picture as it is written, by one rule for all: the unit (K, M or B) only where no number becomes
// unreadable by it (writeChanges decides), and one number of decimals for all, so 3 and 2.1 read "3.0" and "2.1". 0 is
// written "0". A number of 100 or more, as written (in its K, M or B too), has no decimals: "2,160 days" beside "2.1 days".
export function writeValues(values: readonly number[], unit?: string): string[] {
  const { scale, decimals } = writeChanges(values.map((v) => ({ before: v, after: v })));
  const size = scale === 'B' ? 1e9 : scale === 'M' ? 1e6 : scale === 'K' ? 1e3 : 1;
  const formatOf = (digits: number) =>
    new Intl.NumberFormat('en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const format = formatOf(decimals);
  const whole = formatOf(0);
  return values.map((v) => {
    const scaled = cleanNumber(v / size);
    const zero = Number(Math.abs(scaled).toFixed(decimals)) === 0;
    const sign = scaled < 0 && !zero ? MINUS : '';
    const big = Number(Math.abs(scaled).toFixed(decimals)) >= 100;
    const body = zero ? '0' : `${(big ? whole : format).format(Math.abs(scaled))}${scale}`;
    if (unit === undefined) return `${sign}${body}`;
    if (CURRENCIES.has(unit)) return `${sign}${unit}${body}`;
    return /^\p{L}/u.test(unit) ? `${sign}${body} ${unit}` : `${sign}${body}${unit}`;
  });
}

const lastWords = (data: MultiplesData): string[] =>
  writeValues(
    data.panels.map((p) => p.values[p.values.length - 1]!),
    data.unit,
  );

const isAccent = (data: MultiplesData, p: Panel): boolean =>
  !data.panels.some((q) => q.highlight === true) || p.highlight === true;

const wordsOf = (data: MultiplesData): string => {
  const written = writeValues(
    data.panels.flatMap((p) => p.values),
    data.unit,
  );
  const averages = data.average === true ? writeValues(averageOf(data), data.unit) : [];
  const n = data.x.length;
  const say = (panel: number, i: number) => written[panel * n + i]!;
  const marked = data.panels.filter((p) => p.highlight === true);
  return [
    marked.length > 0 ? `Highlighted: ${marked.map((p) => p.name).join(', ')}.` : undefined,
    ...data.panels.map(
      (p, k) =>
        `${p.name}${p.highlight === true ? ' (highlighted)' : ''}: ${data.x.map((x, i) => `${say(k, i)} at ${x}`).join(', ')}.`,
    ),
    data.average === true
      ? `Average of all panels: ${data.x.map((x, i) => `${averages[i]!} at ${x}`).join(', ')}.`
      : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
};

// Every string the picture draws, so its fonts are there before anything is measured.
const textsOf = (data: MultiplesData): string[] => [
  ...data.x,
  ...data.panels.map((p) => p.name),
  ...lastWords(data),
  ...(data.average === true ? [AVERAGE] : []),
];

type Rect = { x: number; y: number; w: number; h: number };

export type MultiplesLayout = {
  size: (typeof SIZES)[number];
  cols: number;
  cw: number;
  ch: number;
  stacked: boolean;
  headH: number;
  names: string[][];
  valueW: number;
  plotTop: number;
  plotH: number;
  xs: number[];
  axisH: number;
  ticks: Ticks;
  yOf: (v: number) => number;
  cellAt: (i: number) => { x: number; y: number };
  // Where "Average" is written: the panel and its box in that panel's own coordinates.
  average?: { panel: number; box: Rect; inFade: boolean };
};

type Candidate = {
  score: number;
  layout: Omit<MultiplesLayout, 'average'>;
};

type Pt = { x: number; y: number };

// The panel's own line, its dot and the average line, in the panel's own coordinates.
export type Shapes = {
  points: Pt[];
  averagePoints: Pt[];
  end: Pt;
  zero: number;
  // One fade for each side of the zero line the panel reaches: from the line's far value (FADE visible) to the zero line (none).
  fades: {
    side: 'up' | 'down';
    far: number;
    zero: number;
    opacityAtLine: number;
    opacityAtZero: number;
    clip: Rect;
  }[];
};

export function shapesOf(data: MultiplesData, l: MultiplesLayout, i: number): Shapes {
  const p = data.panels[i]!;
  const { xs, yOf } = l;
  const points = p.values.map((v, k) => ({ x: xs[k]!, y: yOf(v) }));
  const last = p.values.length - 1;
  const zero = yOf(0);
  const hi = Math.max(...p.values);
  const lo = Math.min(...p.values);
  const fades: Shapes['fades'] = [];
  if (hi > 0)
    fades.push({
      side: 'up',
      far: yOf(hi),
      zero,
      opacityAtLine: FADE,
      opacityAtZero: 0,
      clip: { x: 0, y: 0, w: l.cw, h: zero },
    });
  if (lo < 0)
    fades.push({
      side: 'down',
      far: yOf(lo),
      zero,
      opacityAtLine: FADE,
      opacityAtZero: 0,
      clip: { x: 0, y: zero, w: l.cw, h: l.ch - zero },
    });
  return {
    points,
    averagePoints:
      data.average === true ? averageOf(data).map((v, k) => ({ x: xs[k]!, y: yOf(v) })) : [],
    end: { x: xs[last]!, y: yOf(p.values[last]!) },
    zero,
    fades,
  };
}

// Every text of every panel as a box in the panel's own coordinates, as Panels sets them.
export function textBoxes(data: MultiplesData, l: MultiplesLayout, family: string) {
  const words = lastWords(data);
  const lineH = Math.round(l.size.name * LINE);
  const valueH = Math.round(l.size.value * LINE);
  const labelY = l.plotTop + l.plotH + AXIS_GAP;
  const box = (
    x: number,
    y: number,
    text: string,
    size: number,
    weight: number,
    h: number,
  ): Rect => ({
    x,
    y,
    w: textWidth(text, family, size, weight),
    h,
  });
  return data.panels.map((p, i) => {
    const lead = p.highlight === true ? 700 : 500;
    const value = box(0, 0, words[i]!, l.size.value, 700, valueH);
    if (l.stacked) value.y = l.names[i]!.length * lineH;
    else value.x = l.cw - value.w;
    const first = box(0, labelY, data.x[0]!, l.size.axis, 500, l.axisH);
    const end = box(0, labelY, data.x[data.x.length - 1]!, l.size.axis, 500, l.axisH);
    end.x = l.cw - end.w;
    return {
      name: l.names[i]!.map((line, k) => box(0, k * lineH, line, l.size.name, lead, lineH)),
      value,
      first,
      last: end,
    };
  });
}

// The places the "Average" name can go: in each panel where the average line can be told from the panel's own line, the
// spot nearest the average line that keeps clear of that panel's own line, its dot, the zero line and the average line
// itself. Undefined when no panel has room.
function placeAverage(
  data: MultiplesData,
  l: Omit<MultiplesLayout, 'average'>,
  family: string,
  clearOfFade: boolean,
): MultiplesLayout['average'] {
  const avg = averageOf(data);
  const w = textWidth(AVERAGE, family, l.size.axis, 600) + 4;
  const h = l.axisH;
  const x0 = l.xs[0]!;
  const x1 = l.xs[l.xs.length - 1]!;
  const at = (ys: number[], x: number) => {
    const t = Math.min(Math.max((x - x0) / (x1 - x0), 0), 1) * (ys.length - 1);
    const k = Math.min(Math.floor(t), ys.length - 2);
    return ys[k]! + (ys[k + 1]! - ys[k]!) * (t - k);
  };
  const avgY = avg.map(l.yOf);
  const zero = l.yOf(0);
  const bottom = l.plotTop + l.plotH;
  let best: { panel: number; box: Rect; distance: number } | undefined;
  data.panels.forEach((p, panel) => {
    const lineY = p.values.map(l.yOf);
    // Written only where the average line can be told from this panel's line.
    if (!lineY.some((y, k) => Math.abs(y - avgY[k]!) >= TELLS_APART)) return;
    const STEP = 4;
    const bands = (x: number): [number, number][] => {
      const a = at(lineY, x);
      const b = at(lineY, x + STEP);
      const c = at(avgY, x);
      const d = at(avgY, x + STEP);
      return [
        clearOfFade
          ? [Math.min(a, b, zero) - CLEAR_OF_LINE, Math.max(a, b, zero) + CLEAR_OF_LINE]
          : [Math.min(a, b) - CLEAR_OF_LINE, Math.max(a, b) + CLEAR_OF_LINE],
        [zero - 5, zero + 5],
        [Math.min(c, d) - 8, Math.max(c, d) + 8],
      ];
    };
    for (let bx = x0; bx + w <= x1 + 6; bx += 6) {
      const spans: [number, number][] = [];
      for (let x = bx; x <= bx + w + STEP; x += STEP) spans.push(...bands(Math.min(x, x1)));
      for (let by = l.plotTop; by + h <= bottom; by += 4) {
        if (spans.some(([a, b]) => a < by + h && b > by)) continue;
        const distance = Math.abs(by + h / 2 - at(avgY, bx + w / 2));
        if (!best || distance < best.distance)
          best = { panel, box: { x: bx, y: by, w, h }, distance };
      }
    }
  });
  return best ? { panel: best.panel, box: best.box, inFade: !clearOfFade } : undefined;
}

// Places the picture by measuring it: every grid of columns and rows, in each type size and with the value beside or under
// the name, scored by the size of its plots; the best that has room for every text (and the average's name) wins.
// Gives undefined when none does, so the picture is refused.
export function layoutMultiples(
  data: MultiplesData,
  width: number,
  height: number,
  family: string,
): MultiplesLayout | undefined {
  const n = data.panels.length;
  const ticks = scaleOf(data);
  const words = lastWords(data);
  const found: Candidate[] = [];
  const span = ticks.hi - ticks.lo;
  for (const size of SIZES) {
    const lineH = Math.round(size.name * LINE);
    const valueH = Math.round(size.value * LINE);
    const axisH = Math.round(size.axis * LINE);
    const valueW = Math.max(...words.map((w) => textWidth(w, family, size.value, 700))) + 2;
    const first = textWidth(data.x[0]!, family, size.axis, 500);
    const last = textWidth(data.x[data.x.length - 1]!, family, size.axis, 500);
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const cw = (width - 2 * SIDE - (cols - 1) * GAP_X) / cols;
      const ch = (height - 2 * EDGE - (rows - 1) * GAP_Y) / rows;
      if (cw - 14 < MIN_PLOT_W || first + last + 16 > cw) continue;
      for (const stacked of [false, true]) {
        // A value under its name must fit the panel's width; beside it takes what it needs off the name's room.
        if (stacked && valueW > cw) continue;
        const nameW = stacked ? cw : cw - valueW - NAME_GAP;
        if (nameW < 40) continue;
        const names = data.panels.map((p) =>
          wrapText(p.name, family, size.name, p.highlight === true ? 700 : 500, nameW),
        );
        if (names.some((lines) => lines.length > MAX_NAME_LINES)) continue;
        // A word cut in the middle is a last resort: only where no grid keeps every word whole is it chosen.
        const cut = data.panels.filter((p) =>
          p.name
            .split(' ')
            .some(
              (word) =>
                textWidth(word, family, size.name, p.highlight === true ? 700 : 500) > nameW,
            ),
        ).length;
        const most = Math.max(...names.map((lines) => lines.length));
        const headH = stacked ? most * lineH + valueH : Math.max(most * lineH, valueH);
        const plotTop = headH + HEAD_GAP;
        const plotH = ch - plotTop - AXIS_GAP - axisH;
        if (plotH < MIN_PLOT_H) continue;
        const plotW = cw - 14;
        const inner = plotH - DOT_ROOM;
        const xs = data.x.map((_, i) => 3 + (i * plotW) / (data.x.length - 1));
        found.push({
          // A plot taller than three quarters of its width gains nothing for a line, so it does not count for more.
          score: plotW * Math.min(plotH, 0.75 * plotW) * (1 + 0.03 * (size.name - 22)) * 0.3 ** cut,
          layout: {
            size,
            cols,
            cw,
            ch,
            stacked,
            headH,
            names,
            valueW,
            plotTop,
            plotH,
            xs,
            axisH,
            ticks,
            yOf: (v) => plotTop + DOT_ROOM + ((ticks.hi - v) / span) * inner,
            cellAt: (i) => ({
              x: SIDE + (i % cols) * (cw + GAP_X),
              y: EDGE + Math.floor(i / cols) * (ch + GAP_Y),
            }),
          },
        });
      }
    }
  }
  found.sort((a, b) => b.score - a.score);
  for (const { layout } of found) {
    if (data.average !== true) return layout;
    // Where no panel's line differs from the average, "Average" is not written: the words keep it.
    const named = data.panels.some((p) => {
      const avg = averageOf(data);
      return p.values.some((v, k) => Math.abs(layout.yOf(v) - layout.yOf(avg[k]!)) >= TELLS_APART);
    });
    if (!named) return layout;
    // Beside the lines, off the fade; where no panel has such room (a line at the very top), over the fade in full ink.
    const average =
      placeAverage(data, layout, family, true) ?? placeAverage(data, layout, family, false);
    if (average) return { ...layout, average };
  }
  return undefined;
}

export type Remedy = {
  words: string;
  apply(
    data: MultiplesData,
    width: number,
    height: number,
  ): { data: MultiplesData; width: number; height: number };
};

const cutTo = (text: string, n: number) => [...text].slice(0, n).join('');
const WIDER = [820, 856, 936, 1680];
const SLOT_SIZES = [
  [820, 620],
  [856, 840],
  [936, 580],
  [1680, 580],
] as const;

// Each thing the author could change, with what changing it does to the data.
const REMEDIES: {
  words: string;
  applies(d: MultiplesData, w: number): boolean;
  apply: Remedy['apply'];
}[] = [
  {
    words: 'a shorter first and last x label',
    applies: (d) => d.x[0]!.length > 3 || d.x[d.x.length - 1]!.length > 3,
    apply: (d, width, height) => ({
      data: {
        ...d,
        x: d.x.map((label, i) => (i === 0 || i === d.x.length - 1 ? cutTo(label, 3) : label)),
      },
      width,
      height,
    }),
  },
  {
    words: 'shorter panel names',
    applies: (d) => d.panels.some((p) => p.name.length > 12),
    apply: (d, width, height) => ({
      data: { ...d, panels: d.panels.map((p) => ({ ...p, name: cutTo(p.name, 12) })) },
      width,
      height,
    }),
  },
  {
    words: 'a shorter unit',
    applies: (d) => d.unit !== undefined && d.unit.length > 3,
    apply: (d, width, height) => ({
      data: { ...d, unit: cutTo(d.unit ?? '', 3) },
      width,
      height,
    }),
  },
  {
    words: 'fewer panels',
    applies: (d) => d.panels.length > 2,
    apply: (d, width, height) => ({
      data: { ...d, panels: d.panels.slice(0, d.panels.length - 1) },
      width,
      height,
    }),
  },
  {
    words: 'a wider slot',
    applies: (_, w) => WIDER.some((x) => x > w),
    apply: (d, width) => {
      const wider = SLOT_SIZES.filter(([x]) => x > width).sort((a, b) => a[0] - b[0])[0]!;
      return { data: d, width: wider[0], height: wider[1] };
    },
  },
  {
    words: 'leaving the average off',
    applies: (d) => d.average === true,
    apply: (d, width, height) => ({ data: { ...d, average: false }, width, height }),
  },
];

// What makes a picture that cannot be drawn draw, found by trying each change alone; when none does alone, the changes
// together; empty when not even those do.
export function whatHelps(
  data: MultiplesData,
  width: number,
  height: number,
  family: string,
): Remedy[] {
  const draws = (r: { data: MultiplesData; width: number; height: number }) =>
    layoutMultiples(r.data, r.width, r.height, family) !== undefined;
  const open = REMEDIES.filter((r) => r.applies(data, width));
  const alone = open.filter((r) => draws(r.apply(data, width, height)));
  if (alone.length > 0) return alone;
  const together: Remedy = {
    words: open.map((r) => r.words).join(' and '),
    apply: (d, w, h) =>
      open.reduce((at, r) => r.apply(at.data, at.width, at.height), {
        data: d,
        width: w,
        height: h,
      }),
  };
  return open.length > 0 && draws(together.apply(data, width, height)) ? [together] : [];
}

// The words of a refusal: what to change, found by trying.
export function refusalFor(
  data: MultiplesData,
  width: number,
  height: number,
  family: string,
): string {
  const help = whatHelps(data, width, height, family);
  const head = "The small-multiples picture doesn't fit this slot: ";
  if (help.length === 0)
    return `${head}use fewer panels, shorter names, shorter x labels and a shorter unit together, or a wider slot.`;
  if (help.length === 1 && help[0]!.words.includes(' and '))
    return `${head}use all of these together: ${help[0]!.words}.`;
  const words = help.map((h) => h.words);
  return `${head}use ${words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]!}`}.`;
}

function Plot({
  data,
  layout,
  t,
  ring,
  i,
  gradient,
}: {
  data: MultiplesData;
  layout: MultiplesLayout;
  t: DrawTokens;
  ring: string;
  i: number;
  gradient: string;
}) {
  const p = data.panels[i]!;
  const accent = isAccent(data, p);
  const marked = data.panels.some((q) => q.highlight === true);
  const colour = accent ? t.accent : quietColour(t, 0);
  const strokeWidth = marked ? (p.highlight === true ? 7 : 4) : 5;
  const { cw } = layout;
  const shapes = shapesOf(data, layout, i);
  const points = shapes.points.map((q) => `${q.x},${q.y}`);
  const { zero, end } = shapes;
  const negative = layout.ticks.lo < 0;
  const area = `M ${shapes.points[0]!.x} ${zero} L ${points.join(' L ')} L ${end.x} ${zero} Z`;
  return (
    <svg
      width={cw}
      height={layout.ch}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
      aria-hidden="true"
    >
      {accent
        ? shapes.fades.map((f) => (
            <g key={f.side}>
              <defs>
                <linearGradient
                  id={`${gradient}-${f.side}`}
                  gradientUnits="userSpaceOnUse"
                  x1={0}
                  x2={0}
                  y1={f.far}
                  y2={f.zero}
                >
                  <stop offset="0" stopColor={t.accent} stopOpacity={f.opacityAtLine} />
                  <stop offset="1" stopColor={t.accent} stopOpacity={f.opacityAtZero} />
                </linearGradient>
                <clipPath id={`${gradient}-${f.side}-clip`}>
                  <rect x={f.clip.x} y={f.clip.y} width={f.clip.w} height={f.clip.h} />
                </clipPath>
              </defs>
              <path
                data-fade={f.side}
                d={area}
                fill={`url(#${gradient}-${f.side})`}
                clipPath={`url(#${gradient}-${f.side}-clip)`}
              />
            </g>
          ))
        : null}
      <line
        {...(negative ? { 'data-zero': '' } : { 'data-base': '' })}
        x1={0}
        x2={cw}
        y1={zero}
        y2={zero}
        stroke={quietColour(t, 1)}
        strokeWidth={2}
      />
      {data.average === true ? (
        <polyline
          data-average
          points={shapes.averagePoints.map((q) => `${q.x},${q.y}`).join(' ')}
          fill="none"
          stroke={t.muted}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray="1 8"
        />
      ) : null}
      <polyline
        data-line
        points={points.join(' ')}
        fill="none"
        stroke={colour}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        data-end
        cx={end.x}
        cy={end.y}
        r={p.highlight === true ? 11 : 9}
        fill={colour}
        stroke={ring}
        strokeWidth={4}
      />
    </svg>
  );
}

function Panels({
  data,
  layout,
  t,
  ring,
}: {
  data: MultiplesData;
  layout: MultiplesLayout;
  t: DrawTokens;
  ring: string;
}) {
  const id = useId();
  const { size, names, stacked, cw, ch, plotTop, plotH, axisH } = layout;
  const words = lastWords(data);
  const valueInk = nearestPassing(t.accent, t.card, 4.5) ?? t.ink;
  const lineH = Math.round(size.name * LINE);
  const valueH = Math.round(size.value * LINE);
  const last = data.x.length - 1;
  const axisStyle = {
    position: 'absolute',
    top: plotTop + plotH + AXIS_GAP,
    height: axisH,
    fontSize: size.axis,
    fontWeight: 500,
    lineHeight: `${axisH}px`,
    color: t.muted,
    whiteSpace: 'nowrap',
  } as const;
  return (
    <>
      {data.panels.map((p, i) => {
        const at = layout.cellAt(i);
        const lead = p.highlight === true;
        const accent = isAccent(data, p);
        return (
          <div
            key={i}
            data-panel={i}
            data-highlight={lead}
            style={{ position: 'absolute', left: at.x, top: at.y, width: cw, height: ch }}
          >
            <Plot
              data={data}
              layout={layout}
              t={t}
              ring={ring}
              i={i}
              gradient={`${id}-fade-${i}`}
            />
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: cw,
                height: layout.headH,
                display: 'flex',
                flexDirection: stacked ? 'column' : 'row',
                alignItems: stacked ? 'flex-start' : 'baseline',
                justifyContent: stacked ? 'flex-start' : 'space-between',
                gap: stacked ? 0 : NAME_GAP,
              }}
            >
              <span
                data-name
                style={{
                  fontSize: size.name,
                  fontWeight: lead ? 700 : 500,
                  lineHeight: `${lineH}px`,
                  color: t.ink,
                }}
              >
                {names[i]!.map((line, n) => (
                  <span key={n} style={{ display: 'block', whiteSpace: 'nowrap' }}>
                    {line}
                  </span>
                ))}
              </span>
              <span
                data-value
                style={{
                  fontSize: size.value,
                  fontWeight: 700,
                  lineHeight: `${valueH}px`,
                  color: accent ? valueInk : t.ink,
                  whiteSpace: 'nowrap',
                }}
              >
                {words[i]}
              </span>
            </div>
            <span data-x="first" style={{ ...axisStyle, left: 0 }}>
              {data.x[0]}
            </span>
            <span data-x="last" style={{ ...axisStyle, right: 0 }}>
              {data.x[last]}
            </span>
            {layout.average?.panel === i ? (
              <span
                data-average-name
                style={{
                  position: 'absolute',
                  left: layout.average.box.x,
                  top: layout.average.box.y,
                  fontSize: size.axis,
                  fontWeight: 600,
                  lineHeight: `${axisH}px`,
                  color: layout.average.inFade ? t.ink : t.muted,
                  whiteSpace: 'nowrap',
                }}
              >
                {AVERAGE}
              </span>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

function Draw({ data, width, height, tone }: DrawProps<MultiplesData>) {
  const ref = useRef<HTMLElement>(null);
  // Read once, in the surface the picture sits on: its card is the card the picture is drawn on.
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [500, 600, 700]);
  const family = t?.fontBody;
  const ready = fonts.state === 'ready';
  const layout = useMemo(
    () =>
      family !== undefined && ready ? layoutMultiples(data, width, height, family) : undefined,
    [data, width, height, family, ready],
  );
  const refused = useMemo(
    () =>
      family !== undefined && ready && !layout
        ? refusalFor(data, width, height, family)
        : undefined,
    [data, width, height, family, ready, layout],
  );
  return (
    <figure
      ref={ref}
      aria-label={`Small multiples, ${data.panels.length} panels`}
      className="m-0"
      style={{ width, height, position: 'relative', ...(t ? fontOf(t) : {}) }}
    >
      {t && layout ? (
        <Panels data={data} layout={layout} t={t} ring={t.card} />
      ) : t && ready ? (
        <div data-drawing="failed" data-drawing-error={refused} style={{ width, height }} />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{wordsOf(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<MultiplesData> = {
  name: 'small-multiples',
  check(data, c) {
    const rule = c.object({
      x: c.list(2, 12, c.text(10)),
      panels: c.list(
        2,
        8,
        c.object({
          name: c.text(24),
          values: c.list(1, 12, c.number()),
          highlight: c.optional(c.bool),
        }),
      ),
      unit: c.optional(c.text(8)),
      average: c.optional(c.bool),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    read.panels.forEach((p, i) => {
      if (p.values.length !== read.x.length)
        c.fail(
          `data.panels[${i}].values`,
          `${p.values.length} values, but there are ${read.x.length} x labels`,
        );
    });
    return c.ok() ? read : undefined;
  },
  Draw,
};
