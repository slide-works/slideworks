import { useRef } from 'react';
import { mixColours } from '../../templates/editor/contrast';
import { useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import {
  VISUALLY_HIDDEN,
  quietColour,
  textWidth,
  wrapText,
  writeChanges,
  type WrittenChanges,
} from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

type Row = { label: string; before: number; after: number };
export type BeforeAfterData = {
  before: string;
  after: string;
  unit?: string;
  better: 'up' | 'down';
  rows: Row[];
};

const HEAD = 56;
const DOT = 13;
// The before dot is a ring (centre radius DOT, 5 px stroke: 31 px across, a hole of 21); the after dot is a disc of 20 px that
// sits in that hole. The legend draws the same two marks at the same sizes.
const RING_STROKE = 5;
const RING = 2 * DOT + RING_STROKE;
const DISC = 20;
// A row is never taller than this, so one or two rows stay a compact block, centred in the slot, not stretched.
const MAX_ROW = 120;
const GAP = 24;
const NUMBER_GAP = 10;
// The picture's side margin: the same 24 px the line and stacked pictures keep beside their names.
const SIDE = 24;
// Below this much track numbers drop their unit and the header says "in <unit>" (D3); below the least the dots are too close to read.
const ROOMY_TRACK = 240;
const LEAST_TRACK = 160;
// Type sizes, largest first: a slot that cannot hold the first takes the next, never under the page's 20 px.
const SIZES = [
  { label: 26, value: 26, change: 30 },
  { label: 22, value: 22, change: 26 },
  { label: 20, value: 20, change: 24 },
] as const;
const LINE = 1.2;

const pairsOf = (rows: Row[]) => rows.map((r) => ({ before: r.before, after: r.after }));

// Whether a change is good, bad or none, by which way is better.
export function verdictOf(sign: number, better: 'up' | 'down'): 'good' | 'bad' | 'none' {
  if (sign === 0) return 'none';
  return sign > 0 === (better === 'up') ? 'good' : 'bad';
}

const VERDICT_WORDS = { none: 'no change', good: 'better', bad: 'worse' } as const;

const wordsOf = ({ before, after, unit, better, rows }: BeforeAfterData) => {
  const w = writeChanges(pairsOf(rows), unit);
  return rows
    .map(
      (r, i) =>
        `${r.label}: ${w.before[i]} ${before}, ${w.after[i]} ${after}, ${w.change[i]} (${VERDICT_WORDS[verdictOf(w.sign[i]!, better)]}).`,
    )
    .join(' ');
};

// Every string the picture draws, so its fonts are there before anything is measured.
const textsOf = (data: BeforeAfterData): string[] => {
  const w = writeChanges(pairsOf(data.rows), data.unit);
  const bare = writeChanges(pairsOf(data.rows));
  return [
    data.before,
    data.after,
    ...(data.unit === undefined ? [] : ['in', data.unit]),
    ...data.rows.map((r) => r.label),
    ...w.before,
    ...w.after,
    ...w.change,
    ...bare.before,
    ...bare.after,
    ...bare.change,
  ];
};

export type BeforeAfterLayout = {
  size: (typeof SIZES)[number];
  written: WrittenChanges;
  unitInHeader: boolean;
  labelW: number;
  changeW: number;
  trackLeft: number;
  trackRight: number;
  headerX: number;
  rowH: number;
  top: number;
  lines: string[][];
};

export const REFUSED =
  "The before-after picture doesn't fit this slot: shorten the row names, the numbers or the two headings, use fewer rows, or put it in a wider slot.";

// Places the picture by measuring it: the largest type at which every row name fits its row, the dots have a track to stand on and
// the header fits. Gives undefined when no type size does, so the picture is refused instead of written over itself.
export function layoutBeforeAfter(
  data: BeforeAfterData,
  width: number,
  height: number,
  family: string,
): BeforeAfterLayout | undefined {
  const { rows } = data;
  const roomy = writeChanges(pairsOf(rows), data.unit);
  const bare = writeChanges(pairsOf(rows));
  const rowH = Math.min(MAX_ROW, (height - HEAD) / rows.length);
  const top = (height - HEAD - rowH * rows.length) / 2;
  for (const size of SIZES) {
    const maxLines = Math.floor((rowH - 6) / (size.label * LINE));
    if (maxLines < 1 || rowH - 6 < size.change * LINE) continue;
    const natural = Math.max(...rows.map((r) => textWidth(r.label, family, size.label, 500))) + 2;
    const headerW = (withUnit: boolean) =>
      RING +
      DISC +
      20 +
      textWidth(data.before, family, size.label, 600) +
      textWidth(data.after, family, size.label, 600) +
      28 +
      (withUnit ? 28 + textWidth(`in ${data.unit}`, family, size.label, 500) : 0);
    const attempts: [WrittenChanges, boolean, number][] =
      data.unit === undefined
        ? [[bare, false, LEAST_TRACK]]
        : [
            [roomy, false, ROOMY_TRACK],
            [bare, true, LEAST_TRACK],
          ];
    for (const [written, unitInHeader, least] of attempts) {
      const changeW =
        Math.max(...written.change.map((c) => textWidth(c, family, size.change, 700))) + 4;
      const valueW =
        Math.max(
          ...[...written.before, ...written.after].map((v) =>
            textWidth(v, family, size.value, 700),
          ),
        ) + 4;
      const sides = 2 * SIDE + changeW + 2 * GAP + 2 * (valueW + NUMBER_GAP + DOT);
      const linesAt = (w: number) => rows.map((r) => wrapText(r.label, family, size.label, 500, w));
      const fitsRows = (w: number) =>
        linesAt(w).every(
          (ls) =>
            ls.length <= maxLines &&
            ls.every((l) => textWidth(l, family, size.label, 500) <= w + 1),
        );
      if (!fitsRows(natural)) continue;
      let lo = 40;
      let hi = Math.ceil(natural);
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (fitsRows(mid)) hi = mid;
        else lo = mid + 1;
      }
      const wanted = Math.min(Math.ceil(natural), Math.round(width * 0.34));
      // A name is never broken inside a word that fits the label column; a word too long for it (no spaces) may be broken, but not into slivers.
      const widest = Math.max(
        ...rows.flatMap((r) =>
          r.label.split(' ').map((w) => textWidth(w, family, size.label, 500)),
        ),
      );
      const floor = Math.min(Math.ceil(natural), widest <= wanted ? Math.ceil(widest) + 2 : 160);
      const labelW = Math.max(lo, floor, Math.min(wanted, width - sides - least));
      const track = width - sides - labelW;
      if (track < least) continue;
      const head = headerW(unitInHeader);
      const headerX = SIDE + labelW + GAP + head <= width - SIDE ? SIDE + labelW + GAP : SIDE;
      if (headerX + head > width - SIDE) continue;
      const trackLeft = SIDE + labelW + GAP + valueW + NUMBER_GAP + DOT;
      return {
        size,
        written,
        unitInHeader,
        labelW,
        changeW,
        trackLeft,
        trackRight: trackLeft + track,
        headerX,
        rowH,
        top,
        lines: linesAt(labelW),
      };
    }
  }
  return undefined;
}

function Rows({
  data,
  width,
  layout,
  height,
  t,
}: {
  data: BeforeAfterData;
  width: number;
  height: number;
  layout: BeforeAfterLayout;
  t: DrawTokens;
}) {
  const { rows, better } = data;
  const { size, written, trackLeft, trackRight, rowH, lines, labelW, changeW, top: top0 } = layout;
  const all = rows.flatMap((r) => [r.before, r.after]);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const at = (v: number) =>
    high === low
      ? (trackLeft + trackRight) / 2
      : trackLeft + ((v - low) / (high - low)) * (trackRight - trackLeft);
  const mark = (verdict: 'good' | 'bad' | 'none') =>
    verdict === 'good' ? t.good : verdict === 'bad' ? t.bad : t.muted;
  const sub = quietColour(t, 0);
  const zero = low < 0 && high > 0 ? at(0) : undefined;
  const chip = (colour: string, ring: boolean) => (
    <i
      style={{
        width: ring ? RING : DISC,
        height: ring ? RING : DISC,
        borderRadius: RING,
        background: ring ? t.card : colour,
        boxShadow: ring ? `inset 0 0 0 ${RING_STROKE}px ${colour}` : undefined,
        display: 'inline-block',
      }}
    />
  );
  return (
    <>
      <div
        data-header
        style={{
          position: 'absolute',
          left: layout.headerX,
          top: top0,
          height: HEAD,
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          fontSize: size.label,
          fontWeight: 600,
          lineHeight: LINE,
          color: t.ink,
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          {chip(sub, true)}
          {data.before}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          {chip(t.accent, false)}
          {data.after}
        </span>
        {layout.unitInHeader && (
          <span style={{ color: t.muted, fontWeight: 500 }}>in {data.unit}</span>
        )}
      </div>
      <svg
        width={width}
        height={height}
        style={{ position: 'absolute', left: 0, top: 0 }}
        aria-hidden="true"
      >
        {zero !== undefined && (
          <line
            x1={zero}
            x2={zero}
            y1={top0 + HEAD}
            y2={top0 + HEAD + rowH * rows.length}
            stroke={t.grid}
            strokeWidth={2}
          />
        )}
        {rows.map((r, i) => {
          const y = top0 + HEAD + rowH * (i + 0.5);
          const verdict = verdictOf(written.sign[i]!, better);
          return (
            <g key={i}>
              {i > 0 && (
                <line
                  x1={SIDE}
                  x2={width - SIDE}
                  y1={top0 + HEAD + rowH * i}
                  y2={top0 + HEAD + rowH * i}
                  stroke={t.grid}
                  strokeWidth={1.5}
                />
              )}
              <line
                x1={at(r.before)}
                x2={at(r.after)}
                y1={y}
                y2={y}
                stroke={mixColours(mark(verdict), t.card, 0.55)}
                strokeWidth={8}
                strokeLinecap="round"
                data-row={i}
                data-verdict={verdict}
              />
              <circle
                cx={at(r.before)}
                cy={y}
                r={DOT}
                fill={t.card}
                stroke={sub}
                strokeWidth={RING_STROKE}
                data-dot="before"
                data-row={i}
              />
              <circle
                cx={at(r.after)}
                cy={y}
                r={DISC / 2}
                fill={t.accent}
                data-dot="after"
                data-row={i}
              />
            </g>
          );
        })}
      </svg>
      {rows.map((r, i) => {
        const y = top0 + HEAD + rowH * i;
        const verdict = verdictOf(written.sign[i]!, better);
        const num = (which: 'before' | 'after') => {
          const value = r[which];
          const other = r[which === 'before' ? 'after' : 'before'];
          // The lower of the two writes its number to its left, the higher to its right; equal values: before left.
          const toLeft = value === other ? which === 'before' : value < other;
          return (
            <span
              data-value={which}
              data-row={i}
              style={{
                position: 'absolute',
                top: y,
                height: rowH,
                display: 'flex',
                alignItems: 'center',
                fontSize: size.value,
                fontWeight: which === 'before' ? 500 : 700,
                lineHeight: LINE,
                color: which === 'before' ? t.muted : t.ink,
                whiteSpace: 'nowrap',
                ...(toLeft
                  ? { right: width - at(value) + DOT + NUMBER_GAP, textAlign: 'right' as const }
                  : { left: at(value) + DOT + NUMBER_GAP, textAlign: 'left' as const }),
              }}
            >
              {written[which][i]}
            </span>
          );
        };
        return (
          <div key={i}>
            <span
              data-label={i}
              style={{
                position: 'absolute',
                left: SIDE,
                top: y,
                width: labelW,
                height: rowH,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                fontSize: size.label,
                fontWeight: 500,
                lineHeight: LINE,
                color: t.ink,
              }}
            >
              {lines[i]!.map((line, n) => (
                <span key={n} style={{ whiteSpace: 'nowrap' }}>
                  {line}
                </span>
              ))}
            </span>
            {num('before')}
            {num('after')}
            <span
              data-change={i}
              style={{
                position: 'absolute',
                right: SIDE,
                top: y,
                width: changeW,
                height: rowH,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                fontSize: size.change,
                fontWeight: 700,
                lineHeight: LINE,
                color: mark(verdict),
                whiteSpace: 'nowrap',
              }}
            >
              {written.change[i]}
            </span>
          </div>
        );
      })}
    </>
  );
}

function Draw({ data, width, height, tone }: DrawProps<BeforeAfterData>) {
  const ref = useRef<HTMLElement>(null);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [500, 600, 700]);
  const layout =
    t && fonts.state === 'ready' ? layoutBeforeAfter(data, width, height, t.fontBody) : undefined;
  return (
    <figure
      ref={ref}
      aria-label={`Before and after: ${data.rows.length} rows, ${data.before} to ${data.after}`}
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

export const kind: PictureKind<BeforeAfterData> = {
  name: 'before-after',
  check(data, c) {
    const rule = c.object({
      before: c.text(16),
      after: c.text(16),
      unit: c.optional(c.text(8)),
      better: c.oneOf(['up', 'down'] as const),
      rows: c.list(1, 8, c.object({ label: c.text(28), before: c.number(), after: c.number() })),
    });
    const read = c.run(rule, data);
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};
