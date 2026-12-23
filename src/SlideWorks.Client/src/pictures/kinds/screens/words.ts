import type { CSSProperties } from 'react';
import { columnsOf } from '../../../drawings/codeFit';

// Tailwind's sr-only, as a style: the words are in the page for a screen reader and are not drawn. The fit check
// skips text clipped to nothing.
export const SR_ONLY: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

// The share of its size that a character takes, estimated high so a reserved box is never too small: a wide (Chinese,
// Japanese, Korean) character, an emoji and the widest capitals and signs (W, M, m, w, @, %) are a whole em, everything
// else 0.62 em.
const NARROW = 0.62;
const WHOLE_EM = /^[WMmw@%]$|^\p{Extended_Pictographic}$/u;

export const widthOf = (text: string, size: number) =>
  [...text].reduce(
    (sum, c) => sum + (columnsOf(c) === 2 || WHOLE_EM.test(c) ? 1 : NARROW) * size,
    0,
  );

// How many lines a text takes in a box `width` px wide at `size` px: it breaks at spaces, and a word longer than the
// line breaks anywhere (as overflow-wrap: anywhere does). Estimated high.
export function linesOf(text: string, size: number, width: number): number {
  if (width <= 0) return 1;
  let rows = 1;
  let used = 0;
  const space = NARROW * size;
  for (const word of text.split(' ')) {
    const w = widthOf(word, size);
    if (used > 0 && used + space + w > width) {
      rows += 1;
      used = 0;
    }
    if (w > width) {
      rows += Math.ceil(w / width) - 1;
      used = w - Math.floor(w / width) * width;
    } else used += (used > 0 ? space : 0) + w;
  }
  return rows;
}
