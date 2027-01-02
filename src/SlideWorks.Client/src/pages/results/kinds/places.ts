// Where a grid's ideas and a picture's pins are drawn, and what is said of a grid's idea (SW-12 K2).
import type { GridAnswers, PinAnswers } from '../types';

// Shares of the drawing's width and height, from its left and top edges.
export type Place = { left: number; top: number };

// One place for each grid item or dot of pins, in their order, or null for an idea nobody placed. Both are stored as
// 0 to 1000 with x from the left; a grid's y runs up from the bottom and a pin's down from the top.
export function placesOf(answers: GridAnswers | PinAnswers): (Place | null)[] {
  if (answers.kind === 'pin')
    return answers.dots.map(([x, y]) => ({ left: x / 1000, top: y / 1000 }));
  return answers.items.map(({ x, y }) =>
    x === null || y === null ? null : { left: x / 1000, top: 1 - y / 1000 },
  );
}

// The words for one axis: the label of the half the idea is in, or a plain word where that end has no label.
function endOf(value: number, ends: [string, string], plain: [string, string]): string {
  const [low, high] = [ends[0] || plain[0], ends[1] || plain[1]];
  if (value === 500) return `halfway between ${low} and ${high}`;
  return value > 500 ? high : low;
}

// Such as "Lots of effort, Small payoff".
export function placeWords(
  { x, y }: GridAnswers['items'][number],
  axes: Pick<GridAnswers, 'x' | 'y'>,
): string {
  if (x === null || y === null) return 'not placed';
  return `${endOf(x, axes.x, ['left', 'right'])}, ${endOf(y, axes.y, ['bottom', 'top'])}`;
}

export type Box = { left: number; top: number; width: number; height: number };

const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

// The top nearest to the box's own where it covers nothing already there and stays inside a drawing of that height.
// With no room inside, it goes below everything.
export function clearTop(box: Box, taken: Box[], height: number): number {
  const lowest = Math.max(0, height - box.height);
  const tops = [
    box.top,
    ...taken.flatMap((other) => [other.top + other.height, other.top - box.height]),
  ];
  const free = tops
    .map((top) => Math.min(lowest, Math.max(0, top)))
    .filter((top) => !taken.some((other) => overlap({ ...box, top }, other)))
    .sort((a, b) => Math.abs(a - box.top) - Math.abs(b - box.top));
  return free[0] ?? Math.max(...taken.map((other) => other.top + other.height));
}
