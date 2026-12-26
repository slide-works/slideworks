import type { Ticks } from '../../../slides/charts/scale';
import { cleanNumber, tickWords, ticksFor } from '../changeShared';
import type { ScatterData } from '../scatter';

// The scatter's arithmetic: its two axes and its trend line. Pure, so it is tested without a browser.

export type Dot = readonly [number, number];
export type Line = { x1: number; y1: number; x2: number; y2: number };

// An axis starts at zero unless all its values share a sign and the one nearest zero is more than half as large as the
// farthest: then zero would only squeeze the dots into a corner.
export function fromZero(values: readonly number[]): boolean {
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (low > 0) return !(low > high / 2);
  if (high < 0) return !(high < low / 2);
  return true;
}

export type Axis = { ticks: Ticks; words: string[] };

export function axisOf(values: readonly number[], count: number): Axis {
  const ticks = ticksFor(values, count, fromZero(values));
  return { ticks, words: tickWords(ticks) };
}

export type Fit = { slope: number; meanX: number; meanY: number };

// The least-squares line of y on x, as a slope through the means. Undefined when every x is the same.
export function fitOf(dots: readonly Dot[]): Fit | undefined {
  const meanX = dots.reduce((total, [x]) => total + x, 0) / dots.length;
  const meanY = dots.reduce((total, [, y]) => total + y, 0) / dots.length;
  let over = 0;
  let under = 0;
  for (const [x, y] of dots) {
    over += (x - meanX) * (y - meanY);
    under += (x - meanX) ** 2;
  }
  if (dots.every(([x]) => x === dots[0]![0]) || under === 0) return undefined;
  return { slope: over / under, meanX, meanY };
}

// The trend from the smallest x to the largest, in data units, cut where it leaves the y axis.
export function trendOf(dots: readonly Dot[], low: number, high: number): Line | undefined {
  const fit = fitOf(dots);
  if (!fit) return undefined;
  const at = (x: number) => fit.meanY + fit.slope * (x - fit.meanX);
  const xs = dots.map(([x]) => x);
  let x1 = Math.min(...xs);
  let x2 = Math.max(...xs);
  if (fit.slope !== 0) {
    const atLow = fit.meanX + (low - fit.meanY) / fit.slope;
    const atHigh = fit.meanX + (high - fit.meanY) / fit.slope;
    x1 = Math.max(x1, Math.min(atLow, atHigh));
    x2 = Math.min(x2, Math.max(atLow, atHigh));
  }
  const clamp = (y: number) => Math.min(high, Math.max(low, y));
  return { x1, y1: clamp(at(x1)), x2, y2: clamp(at(x2)) };
}

export type Direction = 'rises' | 'falls' | 'is flat';

// What the trend does, in a word. A line that climbs or drops by less than a fiftieth of the dots' own height is flat:
// that is what the audience sees.
export function directionOf(dots: readonly Dot[]): Direction | undefined {
  const fit = fitOf(dots);
  if (!fit) return undefined;
  const xs = dots.map(([x]) => x);
  const ys = dots.map(([, y]) => y);
  const climb = cleanNumber(fit.slope * (Math.max(...xs) - Math.min(...xs)));
  if (Math.abs(climb) <= (Math.max(...ys) - Math.min(...ys)) / 50) return 'is flat';
  return climb > 0 ? 'rises' : 'falls';
}

// Every dot, with the float noise cleaned off: values that differ only by noise are one value, or an axis would have no
// length and the trend would be fitted to the noise.
export const dotsOf = (data: ScatterData): Dot[] =>
  data.groups.flatMap((group) => group.dots.map(([x, y]): Dot => [cleanNumber(x), cleanNumber(y)]));
