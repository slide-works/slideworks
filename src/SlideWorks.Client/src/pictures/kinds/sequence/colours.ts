import type { DrawTokens } from '../../../drawings/tokens';
import { windowToneFor } from '../../../drawings/tokens';
import { mixColours } from '../../../templates/editor/contrast';
import { coloursOf as architectureColours, type CardColours } from '../architecture/colours';
import { readable } from '../timeShared';

export type SequenceColours = {
  ground: string;
  card: CardColours;
  // Arrows and bars read at 3:1 on the ground, text at 4.5:1.
  line: string;
  accentLine: string;
  lifeline: string;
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
    ground,
    card: architectureColours(t).card.normal,
    line: readable(mixColours(t.muted, ground, 0.85), [ground], 3),
    accentLine: readable(t.accent, [ground], 3),
    lifeline: readable(mixColours(t.muted, ground, 0.3), [ground], 1.6),
    barFill: mixColours(t.ink, ground, dark ? 0.16 : 0.05),
    text: readable(t.ink, [ground], 4.5),
    reply: readable(t.muted, [ground], 4.5),
    accentText: readable(t.accent, [ground], 4.5),
  };
}
