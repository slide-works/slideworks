import type { DrawTokens } from '../../../drawings/tokens';
import { windowToneFor } from '../../../drawings/tokens';
import { contrastRatio, mixColours } from '../../../templates/editor/contrast';
import { coloursOf as architectureColours, type CardColours } from '../architecture/colours';
import { readable } from '../colourShared';

// The colour that is `colour` mixed into the ground just far enough to stand at `target`:1 against it, no further.
function quiet(colour: string, ground: string, target: number): string {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    if (contrastRatio(mixColours(colour, ground, mid), ground) < target) low = mid;
    else high = mid;
  }
  return mixColours(colour, ground, high);
}

export type SequenceColours = {
  card: CardColours;
  // Arrows read at 3:1 on the card, text at 4.5:1; the outline of a bar and the lifelines stay behind the arrows (1.5:1).
  line: string;
  accentLine: string;
  lifeline: string;
  barLine: string;
  barFill: string;
  text: string;
  reply: string;
  accentText: string;
};

// Every colour of the diagram, made from the card's real colour so it reads on all four palettes and both surfaces.
export function coloursOf(t: DrawTokens): SequenceColours {
  const ground = t.card;
  const dark = windowToneFor(ground) === 'dark';
  return {
    card: architectureColours(t).card.normal,
    line: readable(mixColours(t.muted, ground, 0.85), [ground], 3),
    accentLine: readable(t.accent, [ground], 3),
    lifeline: readable(mixColours(t.muted, ground, 0.3), [ground], 1.6),
    barLine: quiet(t.muted, ground, 1.7),
    barFill: mixColours(t.ink, ground, dark ? 0.16 : 0.05),
    text: readable(t.ink, [ground], 4.5),
    reply: readable(t.muted, [ground], 4.5),
    accentText: readable(t.accent, [ground], 4.5),
  };
}

// The colours of one message: its arrow and its text. A highlight is the accent, a reply's text is the muted ink.
export function messageColours(
  c: SequenceColours,
  m: { kind?: string; highlight?: boolean },
): { line: string; text: string } {
  if (m.highlight === true) return { line: c.accentLine, text: c.accentText };
  return { line: c.line, text: m.kind === 'reply' ? c.reply : c.text };
}
