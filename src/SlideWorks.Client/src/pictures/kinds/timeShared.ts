import { contrastRatio, nearestPassing } from '../../templates/editor/contrast';
import { textWidth } from './changeShared';

// A colour moved the least that reads at `needed`:1 on every ground given; unchanged when none can.
export function readable(colour: string, grounds: string[], needed: number): string {
  let current = colour;
  for (const ground of grounds) current = nearestPassing(current, ground, needed) ?? current;
  return current;
}

// The first of the colours that reads on `back` at `needed`:1, or the best of them when none does (the caller checks).
export function inkOn(back: string, inks: string[], needed: number): { ink: string; ok: boolean } {
  const best = [...inks].sort((a, b) => contrastRatio(b, back) - contrastRatio(a, back))[0]!;
  return { ink: best, ok: contrastRatio(best, back) >= needed };
}

// The width of a text in a weight and size, as the browser sets it in the face now loaded.
export type Measure = (text: string, weight: number, size: number) => number;

export function meterOf(family: string): Measure {
  // A pixel of room, so a width that is rounded down in the browser never cuts a text.
  return (text, weight, size) => textWidth(text, family, size, weight) + 1;
}

const NUMBER = new Intl.NumberFormat('en', { maximumFractionDigits: 20 });
// A number as it was given: 0.4 is 0.4, 1234.5 is 1,234.5. Never rounded.
export const asGiven = (value: number): string => NUMBER.format(value);
