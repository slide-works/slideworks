// Names written on the plot: at a line's end, or beside the last column. They replace the legend, so each is
// wrapped to short lines and the plot keeps a margin as wide as the longest.
import { splitWords } from '../../captions/rows/splitWords';
import { FONT } from './geometry';

// The widest a line of a name may be, in em. A word wider than that is broken, with a hyphen where the script has
// them.
export const NAME_EM = 17;
// Clear space between the plot's last point and the name.
export const NAME_GAP = 24;
export const SWATCH = 18;

const SPACE_EM = 0.35;
const HYPHEN_EM = 0.66;

const MARK = /^(?:\p{M}|\u200d|\ufe0f|\ufe0e)$/u;
const WIDE =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\uff01-\uff60\uffe0-\uffe6]$/u;
// Every pictograph counts, also the ones a font draws as text unless a variation selector asks for the picture
// (a red heart is one).
const EMOJI = /^\p{Extended_Pictographic}$/u;
const CAPITAL = /^\p{Lu}$/u;
const CAPITAL_ASCII = /^[A-Z]$/;
const THAI = /^\p{Script=Thai}$/u;
const LATIN = /^\p{Script=Latin}$/u;

let graphemeSegmenter: Intl.Segmenter | null | undefined;

// Made on first use, not at import: a browser without Intl.Segmenter still loads the chart. null when there is none.
function segmenter(): Intl.Segmenter | null {
  if (graphemeSegmenter === undefined) {
    try {
      graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    } catch {
      graphemeSegmenter = null;
    }
  }
  return graphemeSegmenter;
}

// A text's characters as a reader sees them: a letter with its marks, an emoji with its joiners, is one. Without a
// segmenter the marks and joined characters are glued to the one before by hand, the nearest there is.
export function graphemes(text: string): string[] {
  const segments = segmenter();
  if (segments !== null) return Array.from(segments.segment(text), (part) => part.segment);
  const result: string[] = [];
  let joined = false;
  for (const c of text) {
    if (result.length > 0 && (joined || MARK.test(c))) result[result.length - 1] += c;
    else result.push(c);
    joined = c === '‍';
  }
  return result;
}

// Words filled into lines no wider than NAME_EM. Words are found by the word segmenter, so Thai and Chinese, which
// have no spaces, break between words; a word wider than a line is broken between characters, never inside one.
export function wrapName(name: string): string[] {
  const lines: string[] = [];
  let width = 0;
  for (const word of splitWords(name, 'en')) {
    const wide = lineWidth(word.text);
    const gap = word.space ? SPACE_EM : 0;
    if (lines.length > 0 && width + gap + wide <= NAME_EM) {
      lines[lines.length - 1] += (word.space ? ' ' : '') + word.text;
      width += gap + wide;
      continue;
    }
    if (wide <= NAME_EM) {
      lines.push(word.text);
      width = wide;
      continue;
    }
    width = breakWord(word.text, lines);
  }
  return lines;
}

// Breaks one word that is wider than a line into new lines, each ended with a hyphen when both sides are Latin
// letters. Returns the width of the last line.
function breakWord(text: string, lines: string[]): number {
  const parts = graphemes(text);
  let line = '';
  let width = 0;
  parts.forEach((part, i) => {
    const w = lineWidth(part);
    const last = i === parts.length - 1;
    if (line !== '' && width + w + (last ? 0 : HYPHEN_EM) > NAME_EM) {
      const before = parts[i - 1]!;
      lines.push(LATIN.test(before) && LATIN.test(part) ? `${line}-` : line);
      line = '';
      width = 0;
    }
    line += part;
    width += w;
  });
  lines.push(line);
  return width;
}

// The width reserved right of the plot for these names, with `extra` for a swatch in front of each.
export function namesMargin(names: readonly string[], extra: number): number {
  const longest = Math.max(...names.flatMap(wrapName).map(lineWidth));
  return NAME_GAP + extra + longest * FONT;
}

// A line's width in em, in bold Inter, by kind of character. It errs wide: eight capital Ws measure about 1 em
// each, and a Chinese, Japanese or Korean character is a full em. A mark adds nothing to the letter it sits on.
export function lineWidth(line: string): number {
  let width = 0;
  for (const c of line) {
    if (MARK.test(c)) continue;
    if (WIDE.test(c)) width += 1;
    else if (EMOJI.test(c)) width += 1.2;
    else if (THAI.test(c)) width += 0.7;
    else if ('WM@'.includes(c)) width += 1.1;
    else if ('mw'.includes(c)) width += 0.95;
    else if (CAPITAL.test(c)) width += CAPITAL_ASCII.test(c) ? 0.82 : 0.95;
    else if ("il.,:;|!' ".includes(c)) width += SPACE_EM;
    else width += 0.66;
  }
  return width;
}

// How tall a name stands, in px.
export function nameBlock(name: string): number {
  return wrapName(name).length * FONT * 1.2;
}

// The tallest a name stands, so labels that are this far apart never touch.
export function nameHeight(names: readonly string[]): number {
  return Math.max(...names.map(nameBlock)) + 8;
}
