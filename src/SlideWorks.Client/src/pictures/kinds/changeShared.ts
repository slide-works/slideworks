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

const SCALES = [
  { suffix: 'B', size: 1e9, least: 1 },
  { suffix: 'M', size: 1e6, least: 1 },
  { suffix: 'K', size: 1e3, least: 10 },
] as const;
const CURRENCIES = new Set(['$', '€', '£', '¥', '฿']);

export type WrittenChanges = {
  scale: '' | 'K' | 'M' | 'B';
  decimals: number;
  before: string[];
  after: string[];
  change: string[];
  sign: (-1 | 0 | 1)[];
};

const grouped = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// The number a whole count of 10^-decimals stands for, as written: grouped, no trailing zeros unless `keepZeros`, a real
// minus when it is not 0.
export function writeCount(
  count: bigint,
  decimals: number,
  suffix: string,
  keepZeros = false,
): string {
  const digits = (count < 0n ? -count : count).toString().padStart(decimals + 1, '0');
  const whole = grouped(digits.slice(0, digits.length - decimals));
  const written = digits.slice(digits.length - decimals);
  const fraction = keepZeros ? written : written.replace(/0+$/, '');
  return `${count < 0n ? MINUS : ''}${whole}${fraction === '' ? '' : `.${fraction}`}${count === 0n ? '' : suffix}`;
}

// The unit goes where scale.ts puts it: a currency sign in front (after the minus), a unit of letters after a space, any other directly behind.
export function withUnit(text: string, unit: string | undefined): string {
  if (unit === undefined) return text;
  const sign = text.startsWith(MINUS) || text.startsWith('+') ? text[0]! : '';
  const body = text.slice(sign.length);
  if (CURRENCIES.has(unit)) return `${sign}${unit}${body}`;
  return /^\p{L}/u.test(unit) ? `${text} ${unit}` : `${text}${unit}`;
}

// The one scale of the numbers of a picture, and the fewest decimals at which each of them keeps 3 significant digits or
// is exact, at most 6. `count` is a value on that scale as a whole count of 10^-decimals. No values: no scale, no decimals.
export function numberScale(values: readonly number[]) {
  const largest = Math.max(...values.map(Math.abs));
  const smallest = Math.min(...values.filter((v) => v !== 0).map(Math.abs));
  const picked = SCALES.find(
    (s) => largest >= s.least * s.size && Number.isFinite(smallest) && smallest >= 0.1 * s.size,
  );
  const size = picked?.size ?? 1;
  const scaled = (v: number) => cleanNumber(v / size);
  const count = (v: number, decimals: number) =>
    BigInt(Math.round(Number((scaled(v) * 10 ** decimals).toPrecision(15))));
  const keeps = (v: number, decimals: number) => {
    const value = scaled(v);
    const rounded = Math.abs(Number(value.toFixed(decimals)));
    return Number(value.toFixed(decimals)) === value || rounded >= 10 ** (2 - decimals);
  };
  let decimals = 0;
  while (decimals < 6 && !values.every((v) => keeps(v, decimals))) decimals++;
  const suffix: WrittenChanges['scale'] = picked?.suffix ?? '';
  return { suffix, decimals, scaled, count };
}

// Every number of a picture that sets numbers beside each other (before-after, slope), written once (review round 1, finding 1):
//   Unit:     B, M or K when the largest number is at least 10 of it (1 for M and B) and the smallest that is not 0 is at least
//             0.1 of it; otherwise plain numbers with thousands separators.
//   Decimals: the fewest at which every number keeps 3 significant digits or is exact, then more, one at a time, until every
//             change as written is within 10% of the real change, at most 6. No trailing zeros.
//   Change:   the difference of the two numbers as written, in the same unit; its sign comes from that. 0 is written "0".
export function writeChanges(
  pairs: readonly { before: number; after: number }[],
  unit?: string,
): WrittenChanges {
  const scale = numberScale(pairs.flatMap((p) => [p.before, p.after]));
  const { suffix, scaled, count } = scale;
  let { decimals } = scale;
  const near = (d: number) =>
    pairs.every((p) => {
      const written = Number(count(p.after, d) - count(p.before, d)) / 10 ** d;
      const real = scaled(p.after) - scaled(p.before);
      return Math.abs(written - real) <= 0.1 * Math.abs(real) + 1e-12 * Math.abs(real);
    });
  while (decimals < 6 && !near(decimals)) decimals++;
  const diffs = pairs.map((p) => count(p.after, decimals) - count(p.before, decimals));
  return {
    scale: suffix,
    decimals,
    before: pairs.map((p) =>
      withUnit(writeCount(count(p.before, decimals), decimals, suffix), unit),
    ),
    after: pairs.map((p) => withUnit(writeCount(count(p.after, decimals), decimals, suffix), unit)),
    change: diffs.map((d) =>
      withUnit(`${d > 0n ? '+' : ''}${writeCount(d, decimals, suffix)}`, unit),
    ),
    sign: diffs.map((d) => (d > 0n ? 1 : d < 0n ? -1 : 0)),
  };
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
