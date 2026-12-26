import { cleanNumber } from '../changeShared';
import type { ScatterData } from '../scatter';
import { directionOf, dotsOf } from './geometry';

// A named dot's value in full: the axis rounds, the words must not.
const FULL = new Intl.NumberFormat('en', { maximumSignificantDigits: 12 });
// + 0 turns -0 into 0.
const inFull = (value: number) => FULL.format(cleanNumber(value) + 0).replace('-', '\u2212');

// The scatter in words, for a reader who cannot see it (C6).
export function wordsOf(data: ScatterData): string {
  const parts = [`Scatter of ${data.y} (up) by ${data.x} (across).`];
  for (const { name, highlight, dots } of data.groups)
    parts.push(
      `${name}: ${dots.length} ${dots.length === 1 ? 'dot' : 'dots'}${highlight ? ', highlighted' : ''}.`,
    );
  const direction = data.trend === false ? undefined : directionOf(dotsOf(data));
  if (direction) parts.push(`The trend ${direction}.`);
  for (const { group, dot, label } of data.names ?? []) {
    const [x, y] = data.groups.find((g) => g.name === group)!.dots[dot - 1]!;
    parts.push(`${label} (${group}): ${data.x} ${inFull(x)}, ${data.y} ${inFull(y)}.`);
  }
  return parts.join(' ');
}
