// Scales and axis helpers for the hand-drawn chart (D18): nice tick values, a
// linear scale and compact tick labels. No chart library.

export type Ticks = { lo: number; hi: number; step: number; values: number[] };

// Rounds away the float noise that repeated steps leave, such as 0.30000000000000004.
export function clean(value: number): number {
  return Number(value.toPrecision(12));
}

// The 1, 2, 5 or 10 × a power of ten nearest to `raw` (Heckbert's nice numbers).
export function niceStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const fraction = clean(raw / magnitude);
  const nice = fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10;
  return clean(nice * magnitude);
}

// Evenly spaced round tick values from at or below `min` to at or above `max`,
// about `target` steps apart. Equal ends are widened so the axis has a range.
export function niceTicks(min: number, max: number, target = 5): Ticks {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    throw new RangeError(`niceTicks needs finite min <= max (got ${min}, ${max})`);
  }
  let low = min;
  let high = max;
  if (low === high) {
    const pad = low === 0 ? 1 : Math.abs(low) / 2;
    low = low >= 0 && low - pad < 0 ? 0 : low - pad;
    high += pad;
  }
  const step = niceStep((high - low) / target);
  const lo = clean(Math.floor(low / step) * step);
  const hi = clean(Math.ceil(high / step) * step);
  const count = Math.round((hi - lo) / step);
  const values = Array.from({ length: count + 1 }, (_, i) => clean(lo + i * step));
  return { lo, hi, step, values };
}

// Maps [d0, d1] onto [r0, r1].
export function linear(d0: number, d1: number, r0: number, r1: number): (value: number) => number {
  const span = d1 - d0;
  return (value) => (span === 0 ? r0 : r0 + ((value - d0) / span) * (r1 - r0));
}

const COMPACT = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});

// A short label for a value over a bar: 11, 2.5K, 1.2M, 0.25.
export function formatValue(value: number): string {
  return COMPACT.format(clean(value));
}

const UNITS = [
  { scale: 1e9, suffix: 'B' },
  { scale: 1e6, suffix: 'M' },
  { scale: 1e3, suffix: 'K' },
] as const;

// A tick label whose precision comes from the axis step, so ticks a step apart
// never read the same: 101.4K, 101.6K, 101.8K rather than 101K, 102K, 102K.
// `largest` is the largest tick's magnitude: every tick on an axis shares its
// compact unit (K, M or B), unless the step is under a hundredth of that unit,
// when the labels stay in plain numbers.
export function formatTick(value: number, step: number, largest: number): string {
  const unit = UNITS.find((u) => largest >= u.scale && step >= u.scale / 100) ?? {
    scale: 1,
    suffix: '',
  };
  const scaled = clean(value / unit.scale) + 0; // + 0 turns -0 into 0
  if (scaled === 0) return '0';
  const digits = Math.max(0, Math.ceil(-Math.log10(clean(step / unit.scale)) - 1e-9));
  const number = new Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(scaled);
  return number + unit.suffix;
}

const CURRENCY = new Set(['$', '€', '£', '¥', '฿']);

// How many decimals a number needs to be written exactly (after the float noise is cleaned off).
function decimalsOf(value: number): number {
  for (let digits = 0; digits < 12; digits++) {
    if (Math.abs(Number(value.toFixed(digits)) - value) <= Math.abs(value) * 1e-12) return digits;
  }
  return 12;
}

// The last value of a series, written beside its name: in the axis's compact unit like a tick. The rule for its
// decimals, applied to the value after it is scaled to that unit (K, M, B):
//   1. at most 4 significant digits (1234567 on an axis in M is 1.235M, 100/3 is 33.33), but never fewer decimals than
//      the axis step needs;
//   2. never more decimals than the value itself has (Intl writes no more than there are, so 71 stays 71);
//   3. if that rounding lands on a whole number the value is not (99.999 would read 100), decimals are added one at a
//      time until it no longer does. This is the one exception to rule 1: 99.999 is written with 5 digits.
// A currency sign goes in front of the number, after a minus sign; a unit of letters follows after a space; any other
// unit follows directly.
export function lastValueText(value: number, ticks: Ticks, yUnit: string | undefined): string {
  const largest = Math.max(...ticks.values.map(Math.abs));
  const unit = UNITS.find((u) => largest >= u.scale && ticks.step >= u.scale / 100) ?? {
    scale: 1,
    suffix: '',
  };
  const scaled = clean(value / unit.scale) + 0;
  const stepDigits = Math.max(0, Math.ceil(-Math.log10(clean(ticks.step / unit.scale)) - 1e-9));
  const magnitude = Math.abs(scaled);
  const own = decimalsOf(magnitude);
  let digits = Math.max(stepDigits, magnitude === 0 ? 0 : 3 - Math.floor(Math.log10(magnitude)));
  // Rounded to a whole number that the value is not: add decimals until it reads as what it is.
  while (
    digits < own &&
    Number.isInteger(Number(magnitude.toFixed(digits))) &&
    Number(magnitude.toFixed(digits)) !== magnitude
  )
    digits++;
  const number =
    new Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(magnitude) + unit.suffix;
  const sign = scaled < 0 ? '-' : '';
  if (yUnit === undefined) return sign + number;
  if (CURRENCY.has(yUnit)) return `${sign}${yUnit}${number}`;
  return /^\p{L}/u.test(yUnit) ? `${sign}${number} ${yUnit}` : `${sign}${number}${yUnit}`;
}

// The labels for an axis's ticks: one per value, no two the same.
export function tickLabels(ticks: Ticks): string[] {
  const largest = Math.max(...ticks.values.map(Math.abs));
  return ticks.values.map((value) => formatTick(value, ticks.step, largest));
}

// The total of every series at x slot `index`, rounded so 0.1 + 0.2 is 0.3. The range, the drawn total and the
// description all use this one number.
export function stackTotal(
  series: readonly { values: readonly number[] }[],
  index: number,
): number {
  return clean(series.reduce((sum, s) => sum + s.values[index]!, 0));
}

// The range the y axis has to cover: a stacked chart from 0 to its tallest total, a bar chart always takes in 0,
// and a comparison line counts like a series.
export function valueRange(
  kind: 'line' | 'bar' | 'stacked',
  series: readonly { values: readonly number[] }[],
  compare?: { values: readonly number[] },
): { low: number; high: number } {
  if (kind === 'stacked') {
    const totals = series[0]!.values.map((_, i) => stackTotal(series, i));
    return { low: 0, high: Math.max(...totals) };
  }
  const values = [...series.flatMap((s) => s.values), ...(compare?.values ?? [])];
  const low = Math.min(...values);
  const high = Math.max(...values);
  return kind === 'bar' ? { low: Math.min(0, low), high: Math.max(0, high) } : { low, high };
}
