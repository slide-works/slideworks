import { MINUS, numberScale, withUnit } from '../changeShared';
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

const inFull = new Intl.NumberFormat('en', { maximumSignificantDigits: 12 });

// A number as the hidden words hold it: as it is drawn where that is the whole number, otherwise in full, so a small one
// is not heard as 0 and two close ones are not heard the same.
function faithfulWriter({ rows, unit }: ConfidenceIntervalData) {
  const values = rows.flatMap((r) => [r.effect, r.low, r.high]);
  const writer = valueWriter(values, unit);
  const { decimals, scaled, count } = numberScale(values);
  return (value: number, options?: { unit: false }): string => {
    if (Number(count(value, decimals)) / 10 ** decimals === scaled(value))
      return writer.write(value, { signed: true, ...options });
    const sign = value > 0 ? '+' : value < 0 ? MINUS : '';
    const text = `${sign}${inFull.format(Math.abs(value))}`;
    return options ? text : withUnit(text, unit);
  };
}

// The data in words for a reader who cannot see the picture (C6).
export function wordsOf(data: ConfidenceIntervalData): string {
  const grouped = new Intl.NumberFormat('en');
  const write = faithfulWriter(data);
  const rows = data.rows.map((row) => {
    const range = `${write(row.low, { unit: false })} to ${write(row.high, { unit: false })}`;
    const verdict = RESULT_WORDS[resultOf(row, data.better)];
    return `${row.label}, ${grouped.format(row.n)} ${data.of}: ${write(row.effect)}, ${range}, ${verdict}.`;
  });
  return [`${topLine(data)}.`, ...rows].join(' ');
}
