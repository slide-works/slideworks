import { textWidth } from './changeShared';

// Scripts that write no spaces between words: a line may break at the word edges Intl.Segmenter finds.
const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

export type Wrapped = { lines: string[] } | { tooWide: string };

// The pieces of one space-free token a line may break between: word edges for a script without spaces, otherwise the token
// whole (a word of letters is never cut). A mark or punctuation stays with the word before it.
function piecesOf(token: string): string[] {
  if (!NO_SPACES.test(token)) return [token];
  const pieces: string[] = [];
  for (const { segment, isWordLike } of words.segment(token)) {
    if (!isWordLike && pieces.length > 0) pieces[pieces.length - 1] += segment;
    else pieces.push(segment);
  }
  return pieces;
}

// Wraps `text` into lines no wider than `maxWidth`, breaking only between words. A word (or, in a script without spaces, a
// word piece) wider than a line is returned as `tooWide`, never cut.
export function wrapWords(
  text: string,
  family: string,
  size: number,
  weight: number,
  maxWidth: number,
): Wrapped {
  const fits = (line: string) => textWidth(line, family, size, weight) <= maxWidth;
  const lines: string[] = [];
  let current = '';
  for (const token of text.split(' ').filter((w) => w !== '')) {
    let joiner = ' ';
    for (const piece of piecesOf(token)) {
      if (!fits(piece)) return { tooWide: piece };
      if (current === '') current = piece;
      else if (fits(current + joiner + piece)) current += joiner + piece;
      else {
        lines.push(current);
        current = piece;
      }
      joiner = '';
    }
  }
  if (current !== '') lines.push(current);
  return { lines };
}
