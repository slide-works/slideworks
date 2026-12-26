import { contrastRatio, mixColours } from '../../../templates/editor/contrast';
import type { DrawTokens } from '../../../drawings/tokens';
import { readableOrThrow } from '../waterfall';

// The palest tone of a colour that still stands out of the card at 1.5:1, never paler than half of it.
function paleOf(colour: string, card: string): string {
  for (let share = 0.5; share < 1; share += 0.05) {
    const pale = mixColours(colour, card, share);
    if (contrastRatio(pale, card) >= 1.5) return pale;
  }
  return colour;
}

// Each result's disc, its bar in the pale tone of the same colour, and its words (4.5:1 or more on the card). Colour is
// never the only sign: the words say the result.
export function coloursOf(t: DrawTokens) {
  const tone = (full: string, text: string) => ({ full, pale: paleOf(full, t.card), text });
  return {
    better: tone(t.good, readableOrThrow(t.good, t.card)),
    worse: tone(t.bad, readableOrThrow(t.bad, t.card)),
    none: tone(t.muted, t.muted),
  };
}
