import { useRef } from 'react';
import { mixColours } from '../../templates/editor/contrast';
import { useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import {
  VISUALLY_HIDDEN,
  cleanNumber,
  decimalsOf,
  formatChange,
  formatValue,
  quietColour,
  textWidth,
} from './changeShared';

type Row = { label: string; before: number; after: number };
export type BeforeAfterData = {
  before: string;
  after: string;
  unit?: string;
  better: 'up' | 'down';
  rows: Row[];
};

const LABEL = 26;
const VALUE = 26;
const CHANGE = 30;
const HEAD = 56;
const DOT = 13;
const GAP = 24;
const MIN_TRACK = 240;

// Whether a change is good, bad or none, by which way is better.
export function verdictOf(change: number, better: 'up' | 'down'): 'good' | 'bad' | 'none' {
  if (change === 0) return 'none';
  return change > 0 === (better === 'up') ? 'good' : 'bad';
}

const wordsOf = ({ before, after, unit, better, rows }: BeforeAfterData) => {
  const decimals = decimalsOf(rows.flatMap((r) => [r.before, r.after, r.after - r.before]));
  return rows
    .map((r) => {
      const change = cleanNumber(r.after - r.before);
      const verdict = verdictOf(change, better);
      return `${r.label}: ${formatValue(r.before, decimals, unit)} ${before}, ${formatValue(r.after, decimals, unit)} ${after}, ${formatChange(change, decimals, unit)} (${verdict === 'none' ? 'no change' : verdict === 'good' ? 'better' : 'worse'}).`;
    })
    .join(' ');
};

function Rows({
  data,
  width,
  height,
  t,
}: {
  data: BeforeAfterData;
  width: number;
  height: number;
  t: DrawTokens;
}) {
  const { rows, better } = data;
  const decimals = decimalsOf(rows.flatMap((r) => [r.before, r.after, r.after - r.before]));
  const body = t.fontBody;
  const changes = rows.map((r) => cleanNumber(r.after - r.before));
  // Numbers carry their unit while the dots have room; in a narrow slot the unit moves to the header and numbers go bare.
  const layoutFor = (unit: string | undefined) => {
    const text = changes.map((c) => formatChange(c, decimals, unit));
    const labelW = Math.max(
      140,
      Math.min(
        Math.round(width * 0.34),
        Math.max(...rows.map((r) => textWidth(r.label, body, LABEL, 500))) + 4,
      ),
    );
    const changeW = Math.max(...text.map((c) => textWidth(c, body, CHANGE, 700))) + 4;
    const valueW =
      Math.max(
        ...rows.flatMap((r) =>
          [r.before, r.after].map((v) =>
            textWidth(formatValue(v, decimals, unit), body, VALUE, 600),
          ),
        ),
      ) + 16;
    const left = labelW + GAP + valueW + DOT;
    const right = width - changeW - GAP - valueW - DOT;
    return { unit, text, labelW, changeW, valueW, left, right };
  };
  const roomy = layoutFor(data.unit);
  const bare =
    roomy.right - roomy.left >= MIN_TRACK || data.unit === undefined ? roomy : layoutFor(undefined);
  const { unit, text: changeText, labelW, changeW, left: trackLeft, right: trackRight } = bare;
  const all = rows.flatMap((r) => [r.before, r.after]);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const at = (v: number) =>
    high === low
      ? (trackLeft + trackRight) / 2
      : trackLeft + ((v - low) / (high - low)) * (trackRight - trackLeft);
  const rowH = (height - HEAD) / rows.length;
  const mark = (verdict: 'good' | 'bad' | 'none') =>
    verdict === 'good' ? t.good : verdict === 'bad' ? t.bad : t.muted;
  const sub = quietColour(t, 0);
  const zero = low < 0 && high > 0 ? at(0) : undefined;
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: labelW + GAP,
          top: 0,
          height: HEAD,
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          fontSize: LABEL,
          fontWeight: 600,
          lineHeight: 1.2,
          color: t.ink,
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <i
            style={{
              width: 2 * DOT - 4,
              height: 2 * DOT - 4,
              borderRadius: DOT,
              background: sub,
              display: 'inline-block',
            }}
          />
          {data.before}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <i
            style={{
              width: 2 * DOT - 4,
              height: 2 * DOT - 4,
              borderRadius: DOT,
              background: t.accent,
              display: 'inline-block',
            }}
          />
          {data.after}
        </span>
        {unit === undefined && data.unit !== undefined && (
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
          <line x1={zero} x2={zero} y1={HEAD} y2={height} stroke={t.grid} strokeWidth={2} />
        )}
        {rows.map((r, i) => {
          const y = HEAD + rowH * (i + 0.5);
          const verdict = verdictOf(changes[i]!, better);
          return (
            <g key={i}>
              {i > 0 && (
                <line
                  x1={0}
                  x2={width}
                  y1={HEAD + rowH * i}
                  y2={HEAD + rowH * i}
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
                fill={sub}
                stroke={t.card}
                strokeWidth={4}
                data-dot="before"
              />
              <circle
                cx={at(r.after)}
                cy={y}
                r={DOT}
                fill={t.accent}
                stroke={t.card}
                strokeWidth={4}
                data-dot="after"
              />
            </g>
          );
        })}
      </svg>
      {rows.map((r, i) => {
        const y = HEAD + rowH * i;
        const verdict = verdictOf(changes[i]!, better);
        const side = (value: number, other: number, left: boolean) => {
          // The lower of the two writes its number to its left, the higher to its right; equal values: before left.
          const toLeft = value === other ? left : value < other;
          return toLeft
            ? { right: width - at(value) + DOT + 10, textAlign: 'right' as const }
            : { left: at(value) + DOT + 10, textAlign: 'left' as const };
        };
        const num = (
          value: number,
          other: number,
          left: boolean,
          colour: string,
          weight: number,
        ) => (
          <span
            data-value={left ? 'before' : 'after'}
            style={{
              position: 'absolute',
              top: y,
              height: rowH,
              display: 'flex',
              alignItems: 'center',
              fontSize: VALUE,
              fontWeight: weight,
              lineHeight: 1.2,
              color: colour,
              whiteSpace: 'nowrap',
              ...side(value, other, left),
            }}
          >
            {formatValue(value, decimals, unit)}
          </span>
        );
        return (
          <div key={i}>
            <span
              style={{
                position: 'absolute',
                left: 0,
                top: y,
                width: labelW,
                height: rowH,
                display: 'flex',
                alignItems: 'center',
                fontSize: LABEL,
                fontWeight: 500,
                lineHeight: 1.2,
                color: t.ink,
                overflowWrap: 'anywhere',
              }}
            >
              {r.label}
            </span>
            {num(r.before, r.after, true, t.muted, 500)}
            {num(r.after, r.before, false, t.ink, 700)}
            <span
              data-change={i}
              style={{
                position: 'absolute',
                right: 0,
                top: y,
                width: changeW,
                height: rowH,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                fontSize: CHANGE,
                fontWeight: 700,
                lineHeight: 1.2,
                color: mark(verdict),
                whiteSpace: 'nowrap',
              }}
            >
              {changeText[i]}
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
  const words = wordsOf(data);
  return (
    <figure
      ref={ref}
      aria-label={`Before and after: ${data.rows.length} rows, ${data.before} to ${data.after}`}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {t && <Rows data={data} width={width} height={height} t={t} />}
      <figcaption style={VISUALLY_HIDDEN}>{words}</figcaption>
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
