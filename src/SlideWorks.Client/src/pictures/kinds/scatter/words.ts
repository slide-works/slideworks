import { formatValue } from '../changeShared';
import type { ScatterData } from '../scatter';
import { directionOf, dotsOf } from './geometry';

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
    parts.push(
      `${label} (${group}): ${data.x} ${formatValue(x, 6)}, ${data.y} ${formatValue(y, 6)}.`,
    );
  }
  return parts.join(' ');
}
