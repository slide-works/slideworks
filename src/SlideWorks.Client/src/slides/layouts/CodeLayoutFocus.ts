import type { CodeFocus } from '../slots/code';
import type { Reveal } from '../slots/shared';

// Which lines of the code are lit at a step (SW-1630 C1), and whether the rest are dimmed.
//  - No focus: every line is at full strength, at every step.
//  - Reveal 'all' (the default): every focus is lit from step 0.
//  - Reveal 'one-by-one': step 0 has every line at full strength; step n lights focus 1 to n and dims the rest.
//    A step past the last focus (the callout's) lights every focus, so print and previews show them all.
export type Lit = { lines: ReadonlySet<number>; dim: true } | undefined;

export function litAt(
  focus: readonly CodeFocus[] | undefined,
  reveal: Reveal | undefined,
  step: number,
): Lit {
  if (focus === undefined || focus.length === 0) return undefined;
  const shown = reveal === 'one-by-one' ? Math.min(Math.max(step, 0), focus.length) : focus.length;
  if (shown === 0) return undefined;
  const lines = new Set<number>();
  for (const { from, to } of focus.slice(0, shown)) {
    for (let line = from; line <= to; line++) lines.add(line);
  }
  return { lines, dim: true };
}

// The lit lines in words, for a screen reader: "Lines 3 to 5, line 8". Empty when nothing is lit.
export function litInWords(lines: ReadonlySet<number>): string {
  const sorted = [...lines].sort((a, b) => a - b);
  const runs: string[] = [];
  let start = 0;
  while (start < sorted.length) {
    let end = start;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++;
    runs.push(start === end ? `line ${sorted[start]}` : `lines ${sorted[start]} to ${sorted[end]}`);
    start = end + 1;
  }
  const text = runs.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
