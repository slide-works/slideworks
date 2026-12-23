import { useId, useMemo, useRef } from 'react';
import { fontOf, useDrawTokens, windowToneFor, type DrawTokens } from '../../drawings/tokens';
import { nearestPassing } from '../../templates/editor/contrast';
import type { Ticks } from '../../slides/charts/scale';
import type { DrawProps, PictureKind } from '../types';
import {
  VISUALLY_HIDDEN,
  cleanNumber,
  quietColour,
  textWidth,
  ticksFor,
  valueWords,
  wrapText,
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
// Type sizes, largest first (the page's floor is 20; nothing here is smaller than 22).
const SIZES = [
  { name: 26, value: 30, axis: 22 },
  { name: 24, value: 28, axis: 22 },
  { name: 22, value: 26, axis: 22 },
] as const;
const AVERAGE = 'Average';

export const REFUSED =
  "The small-multiples picture doesn't fit this slot: use fewer panels, shorter panel names or fewer x labels, put it in a wider slot, or leave the average off.";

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

const lastWords = (data: MultiplesData, ticks: Ticks): string[] =>
  data.panels.map((p) => valueWords(p.values[p.values.length - 1]!, ticks, data.unit));

const isAccent = (data: MultiplesData, p: Panel): boolean =>
  !data.panels.some((q) => q.highlight === true) || p.highlight === true;

const wordsOf = (data: MultiplesData): string => {
  const ticks = scaleOf(data);
  const say = (v: number) => valueWords(v, ticks, data.unit);
  const marked = data.panels.filter((p) => p.highlight === true);
  return [
    marked.length > 0 ? `Highlighted: ${marked.map((p) => p.name).join(', ')}.` : undefined,
    ...data.panels.map(
      (p) =>
        `${p.name}${p.highlight === true ? ' (highlighted)' : ''}: ${data.x.map((x, i) => `${say(p.values[i]!)} at ${x}`).join(', ')}.`,
    ),
    data.average === true
      ? `Average of all panels: ${data.x.map((x, i) => `${say(meanOf(data.panels, i))} at ${x}`).join(', ')}.`
      : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
};

// Every string the picture draws, so its fonts are there before anything is measured.
const textsOf = (data: MultiplesData): string[] => [
  ...data.x,
  ...data.panels.map((p) => p.name),
  ...lastWords(data, scaleOf(data)),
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

// The places the "Average" name can go: in each panel, the spot nearest the average line that keeps 8 px from that panel's
// own line, its dot, the zero line and the average line itself. Undefined when no panel has room.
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
    const STEP = 4;
    const bands = (x: number): [number, number][] => {
      const a = at(lineY, x);
      const b = at(lineY, x + STEP);
      const c = at(avgY, x);
      const d = at(avgY, x + STEP);
      return [
        clearOfFade
          ? [Math.min(a, b, zero) - 10, Math.max(a, b, zero) + 10]
          : [Math.min(a, b) - 10, Math.max(a, b) + 10],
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
  const words = lastWords(data, ticks);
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
        const fits = names.every((lines, i) =>
          lines.every(
            (line) =>
              textWidth(line, family, size.name, data.panels[i]!.highlight === true ? 700 : 500) <=
              nameW + 1,
          ),
        );
        if (!fits) continue;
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
    // Beside the lines, off the fade; where no panel has such room (a line at the very top), over the fade in full ink.
    const average =
      placeAverage(data, layout, family, true) ?? placeAverage(data, layout, family, false);
    if (average) return { ...layout, average };
  }
  return undefined;
}

function Plot({
  data,
  layout,
  t,
  i,
  gradient,
}: {
  data: MultiplesData;
  layout: MultiplesLayout;
  t: DrawTokens;
  i: number;
  gradient: string;
}) {
  const p = data.panels[i]!;
  const accent = isAccent(data, p);
  const marked = data.panels.some((q) => q.highlight === true);
  const colour = accent ? t.accent : quietColour(t, 0);
  const strokeWidth = marked ? (p.highlight === true ? 7 : 4) : 5;
  const { xs, yOf, plotTop, plotH, cw } = layout;
  const points = p.values.map((v, k) => `${xs[k]},${yOf(v)}`);
  const base = plotTop + plotH;
  const zero = yOf(0);
  const endX = xs[xs.length - 1]!;
  const endY = yOf(p.values[p.values.length - 1]!);
  const negative = data.panels.some((q) => q.values.some((v) => v < 0));
  const far = p.values.reduce((a, v) => (Math.abs(v) > Math.abs(a) ? v : a), 0);
  const avg = averageOf(data);
  return (
    <svg
      width={cw}
      height={layout.ch}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
      aria-hidden="true"
    >
      {accent ? (
        <>
          <defs>
            <linearGradient
              id={gradient}
              gradientUnits="userSpaceOnUse"
              x1={0}
              x2={0}
              y1={yOf(far)}
              y2={zero}
            >
              <stop offset="0" stopColor={t.accent} stopOpacity={FADE} />
              <stop offset="1" stopColor={t.accent} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path
            data-fade
            d={`M ${xs[0]} ${zero} L ${points.join(' L ')} L ${endX} ${zero} Z`}
            fill={`url(#${gradient})`}
          />
        </>
      ) : null}
      <line
        data-base
        x1={0}
        x2={cw}
        y1={base}
        y2={base}
        stroke={quietColour(t, 1)}
        strokeWidth={2}
      />
      {negative ? (
        <line
          data-zero
          x1={0}
          x2={cw}
          y1={zero}
          y2={zero}
          stroke={quietColour(t, 1)}
          strokeWidth={2}
        />
      ) : null}
      {data.average === true ? (
        <polyline
          data-average
          points={avg.map((v, k) => `${xs[k]},${yOf(v)}`).join(' ')}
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
        cx={endX}
        cy={endY}
        r={p.highlight === true ? 11 : 9}
        fill={colour}
        stroke={t.card}
        strokeWidth={4}
      />
    </svg>
  );
}

function Panels({
  data,
  layout,
  t,
}: {
  data: MultiplesData;
  layout: MultiplesLayout;
  t: DrawTokens;
}) {
  const id = useId();
  const { size, names, stacked, cw, ch, plotTop, plotH, axisH } = layout;
  const words = lastWords(data, layout.ticks);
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
            <Plot data={data} layout={layout} t={t} i={i} gradient={`${id}-fade-${i}`} />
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
                justifyContent: 'space-between',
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

function Draw({ data, width, height, tone: surface }: DrawProps<MultiplesData>) {
  const ref = useRef<HTMLElement>(null);
  const first = useDrawTokens(ref, surface);
  const tone = first === undefined ? surface : windowToneFor(first.card);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [500, 600, 700]);
  const family = t?.fontBody;
  const ready = fonts.state === 'ready';
  const layout = useMemo(
    () =>
      family !== undefined && ready ? layoutMultiples(data, width, height, family) : undefined,
    [data, width, height, family, ready],
  );
  return (
    <figure
      ref={ref}
      aria-label={`Small multiples, ${data.panels.length} panels`}
      className="m-0"
      style={{ width, height, position: 'relative', ...(t ? fontOf(t) : {}) }}
    >
      {t && layout ? (
        <Panels data={data} layout={layout} t={t} />
      ) : t && ready ? (
        <div data-drawing="failed" data-drawing-error={REFUSED} style={{ width, height }} />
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
