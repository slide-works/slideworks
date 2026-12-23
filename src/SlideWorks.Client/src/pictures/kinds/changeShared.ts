import { mixColours } from '../../templates/editor/contrast';
import { columnsOf } from '../../drawings/codeFit';
import type { DrawTokens } from '../../drawings/tokens';

// What the four kinds that show change (line, before-after, stacked, slope) share: one way to write a number, one scale
// for an axis, one way to measure a label and the quiet colours of the series that are not the point.

export const MINUS = '−';

// A number with the floating point noise taken off, so 0.1 + 0.2 is 0.3.
export const cleanNumber = (value: number): number => Number(value.toPrecision(12));

// The sum of values, cleaned once.
export const sumOf = (values: readonly number[]): number =>
  cleanNumber(values.reduce((total, value) => total + value, 0));

// How many decimals the data carries, at most 2: the one count every label, axis and sentence of a picture is written with.
export function decimalsOf(values: readonly number[]): number {
  let most = 0;
  for (const value of values) {
    const [, fraction = ''] = String(cleanNumber(Math.abs(value))).split('.');
    most = Math.max(most, fraction.length);
  }
  return Math.min(2, most);
}

const CURRENCY = ['$', '€', '£', '¥'];
const WHOLE = new Map<number, Intl.NumberFormat>();
const formatter = (decimals: number, compact: boolean, fixed: boolean) => {
  const key = decimals + (compact ? 10 : 0) + (fixed ? 20 : 0);
  let known = WHOLE.get(key);
  if (!known) {
    known = new Intl.NumberFormat('en', {
      useGrouping: true,
      ...(compact
        ? { notation: 'compact', maximumFractionDigits: 1 }
        : { minimumFractionDigits: fixed ? decimals : 0, maximumFractionDigits: decimals }),
    });
    WHOLE.set(key, known);
  }
  return known;
};

// A number as it is written in a picture: grouped thousands, up to `decimals` places (exactly that many when `fixed`, for an axis), a real minus sign, millions as 1.2M,
// and the unit as the data gave it: a currency sign in front, a percent sign tight behind, any other unit after a space.
export function formatValue(value: number, decimals: number, unit?: string, fixed = false): string {
  const clean = cleanNumber(value);
  const body = formatter(decimals, Math.abs(clean) >= 1e6, fixed).format(Math.abs(clean));
  const sign = clean < 0 && Number(body.replace(/[^0-9.]/g, '')) !== 0 ? MINUS : '';
  if (unit === undefined) return `${sign}${body}`;
  if (CURRENCY.includes(unit)) return `${sign}${unit}${body}`;
  return unit === '%' ? `${sign}${body}%` : `${sign}${body} ${unit}`;
}

// A change written with its sign: +4, −2, and 0 as 0.
export function formatChange(value: number, decimals: number, unit?: string): string {
  const clean = cleanNumber(value);
  const text = formatValue(clean, decimals, unit);
  return clean > 0 ? `+${text}` : text;
}

export type Axis = { min: number; max: number; step: number };

// A scale for values: whole steps of 1, 2, 2.5 or 5 times a power of ten, with about `count` of them, always holding
// every value and, when `zero` is set, zero. Equal values, all zeros and a single huge value each get a scale.
export function niceAxis(values: readonly number[], count: number, zero: boolean): Axis {
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (zero) {
    low = Math.min(low, 0);
    high = Math.max(high, 0);
  }
  if (low === high) {
    if (high === 0) high = 1;
    else if (high > 0) low = 0;
    else high = 0;
  }
  const rough = (high - low) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = cleanNumber(
    ([1, 2, 2.5, 5, 10].find((m) => m * magnitude >= rough - 1e-12) ?? 10) * magnitude,
  );
  return {
    min: cleanNumber(Math.floor(low / step + 1e-9) * step),
    max: cleanNumber(Math.ceil(high / step - 1e-9) * step),
    step,
  };
}

export const ticksOf = ({ min, max, step }: Axis): number[] => {
  const ticks: number[] = [];
  for (let at = min; at <= max + step / 1000; at = cleanNumber(at + step)) ticks.push(at);
  return ticks;
};

// The decimals an axis written in steps of `step` needs.
export const stepDecimals = (step: number): number => decimalsOf([step]);

let canvas: CanvasRenderingContext2D | null | undefined;

// The width of a text in pixels in the picture's own font, as the browser sets it; where there is no canvas, an estimate
// that counts a wide character as 1 em and any other as 0.6 em.
export function textWidth(text: string, family: string, size: number, weight: number): number {
  if (canvas === undefined && typeof document !== 'undefined')
    canvas = document.createElement('canvas').getContext('2d');
  if (!canvas) return columnsOf(text) * 0.5 * size * 1.2;
  canvas.font = `${weight} ${size}px ${family}`;
  return Math.ceil(canvas.measureText(text).width);
}

// The colours of the series that are not the point (D17): the first in the accent's past tint, the rest in a light
// grey made of the muted ink and the card, so they sit back without being lost. The names and numbers beside them are
// in full ink, so nothing depends on seeing a pale shade.
export function quietColour(t: DrawTokens, rank: number): string {
  return rank === 0 ? t.accentPast : mixColours(t.muted, t.card, 0.45);
}

// The data in words for a reader who cannot see the picture. Not drawn.
export const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
} as const;

// The x labels to write when there are more than fit: every `step`th, counted back from the last so the last is always
// written. Never rotated.
export function labelStep(count: number, plotWidth: number, widest: number): number {
  const room = Math.max(1, Math.floor(plotWidth / (widest + 28)));
  return Math.max(1, Math.ceil((count - 1) / Math.max(1, room - 1)));
}

const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// A name broken into lines of at most `maxWidth` pixels: at spaces where there are some, and a word wider than a line
// (Japanese and Thai have no spaces) between whole letters, never inside one. A line is never empty.
export function wrapText(
  text: string,
  family: string,
  size: number,
  weight: number,
  maxWidth: number,
): string[] {
  const fits = (line: string) => textWidth(line, family, size, weight) <= maxWidth;
  const lines: string[] = [];
  let current = '';
  const push = (piece: string, joiner: string) => {
    if (current === '') current = piece;
    else if (fits(current + joiner + piece)) current += joiner + piece;
    else {
      lines.push(current);
      current = piece;
    }
  };
  for (const word of text.split(' ')) {
    if (fits(word)) {
      push(word, ' ');
      continue;
    }
    // A word too wide for a line: whole letters until the line is full.
    let piece = '';
    for (const { segment } of letters.segment(word)) {
      if (piece !== '' && !fits(piece + segment)) {
        push(piece, ' ');
        lines.push(current);
        current = '';
        piece = '';
      }
      piece += segment;
    }
    push(piece, ' ');
  }
  if (current !== '') lines.push(current);
  return lines;
}

// The height one row of names needs when the longest takes `lines` lines of `size` px text.
export const NAME_LINE = 1.4;
export const rowFor = (lines: number, size: number): number =>
  Math.round(lines * size * NAME_LINE + 14);
