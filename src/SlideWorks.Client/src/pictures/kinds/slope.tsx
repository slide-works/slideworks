import { useRef } from 'react';
import { spreadLabels } from '../../drawings/chartBase';
import { useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import {
  NAME_LINE,
  VISUALLY_HIDDEN,
  decimalsOf,
  formatValue,
  quietColour,
  rowFor,
  textWidth,
  wrapText,
} from './changeShared';

type Row = { label: string; from: number; to: number; highlight?: boolean };
export type SlopeData = { from: string; to: string; unit?: string; rows: Row[] };

const NAME = 28;
const VALUE = 32;
const HEAD = 56;
const DOT = 10;
const GAP = 28;
const NUMBER_GAP = 14;
// Room left over at the picture's edge, so a name a little wider than measured is not cut.
const SLACK = 16;

const wordsOf = ({ from, to, unit, rows }: SlopeData) => {
  const decimals = decimalsOf(rows.flatMap((r) => [r.from, r.to]));
  const marked = rows.filter((r) => r.highlight === true);
  return [
    marked.length > 0 ? `${marked.map((r) => r.label).join(', ')} is the line to read.` : undefined,
    ...rows.map(
      (r) =>
        `${r.label}: ${formatValue(r.from, decimals, unit)} at ${from}, ${formatValue(r.to, decimals, unit)} at ${to}.`,
    ),
  ]
    .filter((part) => part !== undefined)
    .join(' ');
};

function Rows({
  data,
  width,
  height,
  t,
}: {
  data: SlopeData;
  width: number;
  height: number;
  t: DrawTokens;
}) {
  const { rows, unit } = data;
  const decimals = decimalsOf(rows.flatMap((r) => [r.from, r.to]));
  const body = t.fontBody;
  const weightOf = (r: Row) => (r.highlight === true ? 700 : 500);
  const numberOf = (v: number) => formatValue(v, decimals, unit);
  const numberWidth = (r: Row, v: number) =>
    textWidth(numberOf(v), body, VALUE, r.highlight === true ? 700 : 600);
  // A side takes its longest name up to a quarter of the picture; a longer name goes onto more lines.
  const cap = Math.round(width * (width < 1200 ? 0.34 : 0.26));
  const natural = (side: 'from' | 'to') =>
    Math.max(
      ...rows.map(
        (r) => textWidth(r.label, body, NAME, weightOf(r)) + NUMBER_GAP + numberWidth(r, r[side]),
      ),
    );
  const sideWidth = (side: 'from' | 'to') => Math.min(cap, natural(side));
  const headFrom = textWidth(data.from, body, NAME, 600);
  const headTo = textWidth(data.to, body, NAME, 600);
  const leftW = sideWidth('from');
  const rightW = sideWidth('to');
  const xL = Math.max(leftW + GAP + SLACK, headFrom / 2 + 4);
  const xR = Math.min(width - rightW - GAP - SLACK, width - headTo / 2 - 4);
  const lines = (r: Row, side: 'from' | 'to', room: number) =>
    wrapText(
      r.label,
      body,
      NAME,
      weightOf(r),
      Math.max(60, room - NUMBER_GAP - numberWidth(r, r[side])),
    );
  const left = rows.map((r) => lines(r, 'from', leftW));
  const right = rows.map((r) => lines(r, 'to', rightW));
  const ROW = rowFor(
    Math.max(1, ...left.map((l) => l.length), ...right.map((l) => l.length)),
    NAME,
  );
  const top = HEAD + ROW / 2 + 8;
  const bottom = height - ROW / 2 - 4;
  const all = rows.flatMap((r) => [r.from, r.to]);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const yOf = (v: number) =>
    high === low ? (top + bottom) / 2 : top + ((high - v) / (high - low)) * (bottom - top);
  const spreadL = spreadLabels(
    rows.map((r) => yOf(r.from)),
    ROW,
    { min: top, max: bottom },
  );
  const spreadR = spreadLabels(
    rows.map((r) => yOf(r.to)),
    ROW,
    { min: top, max: bottom },
  );
  const order = [...rows.keys()].sort(
    (a, b) => Number(rows[a]!.highlight === true) - Number(rows[b]!.highlight === true),
  );
  const colour = (r: Row) => (r.highlight === true ? t.accent : quietColour(t, 1));
  const label = (r: Row, i: number, side: 'from' | 'to') => {
    const text = side === 'from' ? left[i]! : right[i]!;
    const y = (side === 'from' ? spreadL : spreadR)[i]!;
    const lead = r.highlight === true;
    const number = (
      <span
        data-value={side}
        style={{
          fontSize: VALUE,
          fontWeight: lead ? 700 : 600,
          lineHeight: 1.2,
          color: lead ? t.accent : t.ink,
          whiteSpace: 'nowrap',
        }}
      >
        {numberOf(r[side])}
      </span>
    );
    const name = (
      <span
        style={{
          fontSize: NAME,
          fontWeight: weightOf(r),
          lineHeight: NAME_LINE,
          color: lead ? t.accent : t.ink,
          textAlign: side === 'from' ? 'right' : 'left',
        }}
      >
        {text.map((line, n) => (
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
          top: y - ROW / 2,
          height: ROW,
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
          <line key={x} x1={x} x2={x} y1={HEAD} y2={height} stroke={t.grid} strokeWidth={2} />
        ))}
        {order.map((i) => {
          const r = rows[i]!;
          const lead = r.highlight === true;
          const a = yOf(r.from);
          const b = yOf(r.to);
          return (
            <g key={i} data-slope={i} data-lead={lead}>
              {[
                [xL - GAP + 6, a, spreadL[i]!],
                [xR + GAP - 6, b, spreadR[i]!],
              ].map(([x, dot, at], n) =>
                Math.abs(dot! - at!) > 4 ? (
                  <path
                    key={n}
                    d={`M ${x! + (n === 0 ? GAP - 6 : -(GAP - 6))} ${dot} L ${x} ${at}`}
                    stroke={quietColour(t, 1)}
                    strokeWidth={2}
                    fill="none"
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
        { x: xL, text: data.from },
        { x: xR, text: data.to },
      ].map(({ x, text }) => (
        <span
          key={text + x}
          style={{
            position: 'absolute',
            left: x,
            top: 0,
            height: HEAD,
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            fontSize: NAME,
            fontWeight: 600,
            lineHeight: 1.2,
            color: t.muted,
            whiteSpace: 'nowrap',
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
  return (
    <figure
      ref={ref}
      aria-label={`Change from ${data.from} to ${data.to}, ${data.rows.length} rows`}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {t && <Rows data={data} width={width} height={height} t={t} />}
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
