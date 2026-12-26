import type { ConfidenceIntervalData } from '../confidence-interval';
import { valueWriter } from '../valueWriter';
import { RESULT_WORDS, resultOf } from './result';

export const NO_CHANGE = 'No change';

// Every number of the picture, written once by one writer: the same scale and decimals on every row.
export function writtenRows({ rows, unit, better }: ConfidenceIntervalData) {
  const writer = valueWriter(
    rows.flatMap((r) => [r.effect, r.low, r.high]),
    unit,
  );
  const end = (value: number) => writer.write(value, { signed: true, unit: false });
  return rows.map((row) => {
    const result = resultOf(row, better);
    return {
      effect: writer.write(row.effect, { signed: true }),
      range: `${end(row.low)} to ${end(row.high)}`,
      result,
      verdict: RESULT_WORDS[result],
    };
  });
}

export const topLine = ({ period, level = 95 }: ConfidenceIntervalData): string =>
  `${period}. Bars show the ${level}% confidence interval`;

// The two ends of the scale, left then right.
export const directions = ({ better }: ConfidenceIntervalData) =>
  better === 'up' ? (['← Worse', 'Better →'] as const) : (['← Better', 'Worse →'] as const);

// The data in words for a reader who cannot see the picture (C6).
export function wordsOf(data: ConfidenceIntervalData): string {
  const grouped = new Intl.NumberFormat('en');
  const rows = writtenRows(data).map(
    (written, i) =>
      `${data.rows[i]!.label}, ${grouped.format(data.rows[i]!.n)} ${data.of}: ${written.effect}, ${written.range}, ${written.verdict}.`,
  );
  return [`${topLine(data)}.`, ...rows].join(' ');
}
