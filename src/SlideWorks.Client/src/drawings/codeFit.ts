// How large code can be drawn (C1), mirroring CodeFit in Core; both are pinned to
// src/contracts/code-fit.json. The type size is the whole number at or below
//   min(32, (w - 96) / (0.6 * columns), (h - 112) / (1.6 * lines))
// where w is one panel's width. All of it is done in whole numbers, so a size that falls exactly
// on a whole number (110 columns in 1680 px is 24) is not lost to floating point.

const MIN_SIZE = 24;
const MAX_SIZE = 32;
const GAP = 48;
const PADDING = 96;
const BAR = 112;

// The numbers a code layout needs to size its window the way the fit rule does (the window's bar and padding, the gap
// between two panels, and the line height as a multiple of the type size). sizeOf does its sums in whole numbers, with
// the line height as 8/5, so a change to this one must be made there too.
export const windowBar = BAR;
export const panelGap = GAP;
export const lineHeightRatio = 1.6;

// Made on first use, so a browser without Intl.Segmenter can still import this module (and so draw
// every slide). Without one, characters are counted in code points.
let segmenter: Intl.Segmenter | null | undefined;

function segmentsOf(line: string): string[] {
  if (segmenter === undefined) {
    try {
      segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    } catch {
      segmenter = null;
    }
  }
  return segmenter === null
    ? Array.from(line)
    : Array.from(segmenter.segment(line), (s) => s.segment);
}

const isWide = (code: number) =>
  (code >= 0x1100 && code <= 0x115f) ||
  (code >= 0x2e80 && code <= 0x303e) ||
  (code >= 0x3041 && code <= 0xa4cf) ||
  (code >= 0xac00 && code <= 0xd7a3) ||
  (code >= 0xf900 && code <= 0xfaff) ||
  (code >= 0xfe30 && code <= 0xfe6f) ||
  (code >= 0xff00 && code <= 0xff60) ||
  (code >= 0xffe0 && code <= 0xffe6) ||
  code === 0x1f004 ||
  code === 0x1f0cf ||
  code === 0x1f18e ||
  (code >= 0x1f191 && code <= 0x1f19a) ||
  (code >= 0x1f200 && code <= 0x1f265) ||
  (code >= 0x1f300 && code <= 0x1f64f) ||
  (code >= 0x1f680 && code <= 0x1f6c5) ||
  code === 0x1f6cc ||
  (code >= 0x1f6d0 && code <= 0x1f6d2) ||
  (code >= 0x1f6d5 && code <= 0x1f6d7) ||
  (code >= 0x1f6dc && code <= 0x1f6df) ||
  (code >= 0x1f6eb && code <= 0x1f6ec) ||
  (code >= 0x1f6f4 && code <= 0x1f6fc) ||
  (code >= 0x1f7e0 && code <= 0x1f7eb) ||
  code === 0x1f7f0 ||
  (code >= 0x1f900 && code <= 0x1f9ff) ||
  (code >= 0x1fa70 && code <= 0x1faf8) ||
  (code >= 0x20000 && code <= 0x3fffd);

// A line's width in columns: a wide character counts 2, a combining mark or a joined emoji with its base 0.
export function columnsOf(line: string): number {
  let columns = 0;
  for (const segment of segmentsOf(line)) {
    columns += isWide(segment.codePointAt(0) ?? 0) ? 2 : 1;
  }
  return columns;
}

// floor(numerator / denominator) for whole numbers, denominator above 0.
const floorDiv = (numerator: number, denominator: number) =>
  (numerator - (((numerator % denominator) + denominator) % denominator)) / denominator;

type Panel = { text: string };

// One panel's own size. `widthTimes2` is the panel's width doubled, so a half pixel stays whole.
function sizeOf(panel: Panel, widthTimes2: number, height: number): number {
  const lines = panel.text.split('\n');
  const columns = Math.max(1, ...lines.map(columnsOf));
  // (w - 96) / (0.6 c) = 5 (w - 96) / (3 c) = 5 (2w - 192) / (6 c)
  const byWidth = floorDiv(5 * (widthTimes2 - 2 * PADDING), 6 * columns);
  // (h - 112) / (1.6 n) = 5 (h - 112) / (8 n)
  const byHeight = floorDiv(5 * (height - BAR), 8 * Math.max(1, lines.length));
  return Math.min(MAX_SIZE, byWidth, byHeight);
}

// The size every panel is drawn at: the smaller of their own. Null when any panel's own size is under 24.
// `width` and `height` are the whole area; with two panels each gets (width - 48) / 2.
export function codeFit({
  panels,
  width,
  height,
}: {
  panels: Panel[];
  width: number;
  height: number;
}): number | null {
  const widthTimes2 = panels.length > 1 ? width - GAP : 2 * width;
  const sizes = panels.map((p) => sizeOf(p, widthTimes2, height));
  if (sizes.length === 0) return null;
  const size = Math.min(...sizes);
  return size < MIN_SIZE ? null : size;
}
