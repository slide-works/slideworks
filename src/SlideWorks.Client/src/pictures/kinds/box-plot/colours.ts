import { nearestPassing } from '../../../templates/editor/contrast';
import type { DrawTokens } from '../../../drawings/tokens';

// The colours of a box plot: marks at least 1.5:1 on the card and words at least 4.5:1, in every palette.
export function coloursOf(t: DrawTokens) {
  const mark = (colour: string) => nearestPassing(colour, t.card, 1.5) ?? t.muted;
  const text = (colour: string) => nearestPassing(colour, t.card, 4.5) ?? t.ink;
  return {
    box: mark(t.accentPast),
    line: mark(t.muted),
    lead: mark(t.accent),
    // The typical value's mark, on a box and on the highlighted box.
    mark: t.ink,
    leadMark: t.card,
    leadText: text(t.accent),
    valueText: text(t.ink),
    quietText: text(t.muted),
  };
}
