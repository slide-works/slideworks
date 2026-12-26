import { useRef } from 'react';
import { useDrawTokens } from '../../drawings/tokens';
import type { Checker } from '../check';
import type { DrawProps, PictureKind } from '../types';
import { afterRead } from './afterRead';
import { VISUALLY_HIDDEN } from './changeShared';
import { IntervalDrawing } from './confidence-interval/IntervalDrawing';
import { layoutInterval } from './confidence-interval/layout';
import { NO_CHANGE, directions, topLine, wordsOf, writtenRows } from './confidence-interval/words';
import { headingOf } from './countedRows';
import { PictureWait, usePictureFonts } from './pictureFonts';
import { valueWriter } from './valueWriter';

// The numbers are differences, so "no change" is 0.
export type ConfidenceIntervalData = {
  unit?: string;
  // Who or what was measured, in the plural.
  of: string;
  period: string;
  // Left out means 95.
  level?: number;
  better: 'up' | 'down';
  rows: { label: string; n: number; effect: number; low: number; high: number }[];
};

type Row = ConfidenceIntervalData['rows'][number];

const LIMIT = 1e12;

function checkRange({ effect, low, high }: Row, path: string, c: Checker) {
  if (low >= high) c.fail(path, `low must be below high (low is ${low}, high is ${high})`);
  else if (effect < low || effect > high)
    c.fail(
      path,
      `effect must lie between low and high (effect is ${effect}, low is ${low}, high is ${high})`,
    );
}

// A number that isn't 0 but that the picture would write as 0 would draw a result beside an end that reads as no change.
// The writer is given the values the drawing gives it, so the two can't disagree.
function checkWritten(rows: readonly { row: Row; path: string }[], c: Checker) {
  const writer = valueWriter(rows.flatMap(({ row }) => [row.effect, row.low, row.high]));
  for (const { row, path } of rows)
    for (const field of ['effect', 'low', 'high'] as const) {
      const value = row[field];
      if (value !== 0 && !/[1-9]/.test(writer.write(value, { unit: false })))
        c.fail(
          `${path}.${field}`,
          `${value} would be written as 0 in this picture. Send every row in a smaller unit, or give this row its own picture`,
        );
    }
}

const REFUSED =
  "The confidence interval picture doesn't fit this slot: shorten the row names, the unit, the period or the name of what is counted, use fewer rows, or put it in a wider slot.";

// Every text the picture draws, for the fonts it must have before it measures.
function textsOf(data: ConfidenceIntervalData): string[] {
  const grouped = new Intl.NumberFormat('en');
  return [
    topLine(data),
    NO_CHANGE,
    ...directions(data),
    headingOf(data.of),
    ...data.rows.flatMap((r) => [r.label, `${grouped.format(r.n)} ${data.of}`]),
    ...writtenRows(data).flatMap((r) => [r.effect, r.range, r.verdict]),
    '0123456789+−.,KMB',
  ];
}

function Draw({ data, width, height, tone }: DrawProps<ConfidenceIntervalData>) {
  const ref = useRef<HTMLElement>(null);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [400, 500, 600, 700]);
  const layout =
    t && fonts.state === 'ready' ? layoutInterval(data, width, height, t.fontBody) : undefined;
  return (
    <figure
      ref={ref}
      aria-label={`Confidence interval: ${data.rows.length} rows, ${data.period}`}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {t && layout ? (
        <IntervalDrawing data={data} width={width} height={height} layout={layout} t={t} />
      ) : t && fonts.state === 'ready' ? (
        <div data-drawing="failed" data-drawing-error={REFUSED} style={{ width, height }} />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{wordsOf(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<ConfidenceIntervalData> = {
  name: 'confidence-interval',
  check(data, c) {
    const value = c.number(-LIMIT, LIMIT);
    const row = c.object({
      label: c.text(28),
      n: c.whole(1, Number.MAX_SAFE_INTEGER),
      effect: value,
      low: value,
      high: value,
    });
    const rows: { row: Row; path: string }[] = [];
    const rule = c.object({
      unit: c.optional(c.text(8)),
      of: c.text(16),
      period: c.text(24),
      level: c.optional(c.number(50, 99.9)),
      better: c.oneOf(['up', 'down'] as const),
      rows: c.list(
        1,
        8,
        afterRead(row, (read, path) => {
          checkRange(read, path, c);
          rows.push({ row: read, path });
        }),
      ),
    });
    const read = c.run(rule, data);
    checkWritten(rows, c);
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};
