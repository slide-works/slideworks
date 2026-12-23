import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { columnsOf } from '../../drawings/codeFit';
import { lastValueText, niceTicks, tickLabels, type Ticks } from '../../slides/charts/scale';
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

// The scale and the words of an axis come from the chart layout's own helpers (slides/charts/scale.ts), so a picture and a
// chart on the same deck write the same number. The one difference is the real minus sign.
export const realMinus = (text: string): string => text.replace(/^(\D*?)-/, `$1${MINUS}`);

// Ticks for values: from zero when `zero` is set, one step size for the whole axis.
export const ticksFor = (values: readonly number[], count: number, zero: boolean): Ticks =>
  niceTicks(
    Math.min(...values, ...(zero ? [0] : [])),
    Math.max(...values, ...(zero ? [0] : [])),
    count,
  );

// The words of an axis's ticks, one per tick, none the same.
export const tickWords = (ticks: Ticks): string[] => tickLabels(ticks).map(realMinus);

// A value beside its line or over its column, in the axis's own unit.
export const valueWords = (value: number, ticks: Ticks, unit?: string): string =>
  realMinus(lastValueText(value, ticks, unit));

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
  if (rank === 0) return t.accentPast;
  // The greys sit behind the first quiet tint on a light card and on a dark one: at most halfway between the 1.5:1 floor
  // and that tint's own contrast, so the second series is always the louder.
  const target = Math.max(1.5, 1.5 + (contrastRatio(t.accentPast, t.card) - 1.5) / 2);
  const grey = (share: number) => mixColours(t.muted, t.card, share);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    if (contrastRatio(grey(mid), t.card) < target) low = mid;
    else high = mid;
  }
  return grey(high);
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

// The x labels to write when there are more than fit: the first and the last always, and as many between as keep
// `widest + 28` px between neighbours. Never rotated. With room for one label only, the last is written.
export function shownLabels(count: number, plotWidth: number, widest: number): Set<number> {
  const last = count - 1;
  const gap = widest + 28;
  const slot = last === 0 ? 0 : plotWidth / last;
  for (let shown = count; shown >= 2; shown--) {
    const at = Array.from({ length: shown }, (_, j) => Math.round((j * last) / (shown - 1)));
    if (at.every((index, j) => j === 0 || (index - at[j - 1]!) * slot >= gap)) return new Set(at);
  }
  return new Set([last]);
}

// Moves labels of different heights apart: `ys` are the wanted centres, `heights` how tall each is, `gap` the air between
// two. Each stays as near its wanted place as the order and the room allow, between `bounds.top` and `bounds.bottom`
// (the edges of the text, so the last line of the lowest label stays above the baseline). When they cannot all fit
// the top wins and the lowest runs past the bottom.
export function spreadHeights(
  ys: readonly number[],
  heights: readonly number[],
  gap: number,
  bounds: { top: number; bottom: number },
): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]! || a - b);
  const out = [...ys];
  const need = (a: number, b: number) => (heights[a]! + heights[b]!) / 2 + gap;
  const down = () =>
    order.forEach((i, k) => {
      out[i] = Math.max(out[i]!, bounds.top + heights[i]! / 2);
      if (k > 0) out[i] = Math.max(out[i]!, out[order[k - 1]!]! + need(order[k - 1]!, i));
    });
  down();
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]!;
    out[i] = Math.min(out[i]!, bounds.bottom - heights[i]! / 2);
    if (k < order.length - 1)
      out[i] = Math.min(out[i]!, out[order[k + 1]!]! - need(i, order[k + 1]!));
  }
  down();
  return out;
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
