// Names written on the plot: at a line's end, or beside the last column. They replace the legend, so each is
// wrapped to short lines and the plot keeps a margin as wide as the longest.
import { FONT } from './geometry';

// The most characters on one line of a name.
export const NAME_LINE = 16;
// Clear space between the plot's last point and the name.
export const NAME_GAP = 24;
export const SWATCH = 18;

// Words filled into lines of at most NAME_LINE characters; a word longer than that is broken, so a name of
// one unbroken run of wide letters still needs only NAME_LINE of them across.
export function wrapName(name: string): string[] {
  const lines: string[] = [];
  for (const word of name.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= NAME_LINE) {
      lines[lines.length - 1] = `${last} ${word}`;
      continue;
    }
    for (let at = 0; at < word.length; at += NAME_LINE) lines.push(word.slice(at, at + NAME_LINE));
  }
  return lines;
}

// The width reserved right of the plot for these names, with `extra` for a swatch in front of each.
export function namesMargin(names: readonly string[], extra: number): number {
  const longest = Math.max(...names.flatMap(wrapName).map(lineWidth));
  return NAME_GAP + extra + longest * FONT;
}

// A line's width in em, in bold Inter, by kind of character. It errs wide: eight capital Ws measure about 1 em each.
export function lineWidth(line: string): number {
  let width = 0;
  for (const c of line) {
    if ('WM@'.includes(c)) width += 1.1;
    else if ('mw'.includes(c)) width += 0.95;
    else if (c >= 'A' && c <= 'Z') width += 0.82;
    else if ("il.,:;|!' ".includes(c)) width += 0.35;
    else width += 0.66;
  }
  return width;
}

// The tallest a name stands, so labels that are this far apart never touch.
export function nameHeight(names: readonly string[]): number {
  return Math.max(...names.map((n) => wrapName(n).length)) * FONT * 1.2 + 8;
}
