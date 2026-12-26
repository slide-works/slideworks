// Where the guess slide draws things: everything is a share of the body's width, 0 at its left edge and 1 at its right.

// The slide body's width in canvas px, and what one character of a number under the line takes of it, a little wide.
export const WIDTH = 1680;
const CHARACTER = 16;
const LABEL_GAP = 24;

type Bin = { from: number; to: number };

export type Scale = (value: number) => number;

// A range of few whole numbers has a bin for each, and each number then has a slot of the width, with the number in its
// middle. Otherwise the line runs from the lowest to the highest.
export function scaleOf(lowest: number, highest: number, bins: Bin[]) {
  const half = bins.every((bin) => bin.from === bin.to) ? 0.5 : 0;
  const at: Scale = (value) => (value - lowest + half) / (highest - lowest + 2 * half);
  return { at, span: (bin: Bin) => ({ left: at(bin.from - half), right: at(bin.to + half) }) };
}

// The smallest whole 1, 2, 2.5 or 5 times a power of ten that is at least `least`.
function roundStep(least: number) {
  for (let power = 1; ; power *= 10) {
    for (const factor of [1, 2, 2.5, 5]) {
      const step = factor * power;
      if (Number.isInteger(step) && step >= least) return step;
    }
  }
}

export type Tick = { value: number; text: string; at: number; anchor: 'start' | 'middle' | 'end' };

// About six numbers for under the line: the lowest, the highest and the round ones between them. A round one is left
// out when it is within half a step of an end, or when its text would touch a neighbour's.
export function ticksOf(
  lowest: number,
  highest: number,
  at: Scale,
  write: (value: number) => string,
): Tick[] {
  const place = (value: number) => {
    const text = write(value);
    const width = text.length * CHARACTER;
    const centre = at(value) * WIDTH;
    const anchor: Tick['anchor'] =
      centre - width / 2 < 0 ? 'start' : centre + width / 2 > WIDTH ? 'end' : 'middle';
    const left = anchor === 'start' ? 0 : anchor === 'end' ? WIDTH - width : centre - width / 2;
    return { tick: { value, text, at: at(value), anchor }, left, right: left + width };
  };
  const step = roundStep((highest - lowest) / 5);
  const last = place(highest);
  const kept = [place(lowest)];
  for (let value = Math.ceil(lowest / step) * step; value < highest; value += step) {
    if (value - lowest < step / 2 || highest - value < step / 2) continue;
    const next = place(value);
    if (next.left >= kept[kept.length - 1].right + LABEL_GAP && next.right <= last.left - LABEL_GAP)
      kept.push(next);
  }
  return [...kept, last].map(({ tick }) => tick);
}
