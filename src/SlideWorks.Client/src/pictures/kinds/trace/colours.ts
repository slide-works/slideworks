import type { DrawTokens } from '../../../drawings/tokens';
import { contrastRatio, mixColours } from '../../../templates/editor/contrast';
import { quietColour } from '../changeShared';
import { readable } from '../colourShared';
import { inkOn } from '../timeShared';

export type BarColours = { fill: string; text: string; textReads: boolean };
export type TraceColours = {
  ink: string;
  muted: string;
  tick: string;
  outline: string;
  // normal: a span that has children (the structure, quiet); leaf: a span with none (the accent); slow and error.
  bar: { normal: BarColours; leaf: BarColours; slow: BarColours; error: BarColours };
  // The word beside a slow or an error span: its text on its own tint.
  pill: Record<'slow' | 'error', { back: string; border: string; text: string }>;
};

// Every colour of the trace, made from the card's real colour so it reads on all four palettes and both surfaces: bars
// at 1.5:1, text at 4.5:1 on whatever it is set on.
export function coloursOf(t: DrawTokens): TraceColours {
  const ground = t.card;
  // A bar is seen at 1.5:1 on the card and carries its length in ink at 4.5:1: a colour that cannot is mixed into the card
  // until it can, so the bar is pale rather than the length being lost.
  const carry = (fill: string): BarColours => {
    const { ink, ok } = inkOn(fill, [t.ink, t.card, t.paper], 4.5);
    return { fill, text: ink, textReads: ok };
  };
  const bar = (colour: string): BarColours => {
    const first = readable(colour, [ground], 1.5);
    const made = carry(first);
    if (made.textReads) return made;
    for (let share = 0.95; share > 0.1; share -= 0.05) {
      const fill = mixColours(first, ground, share);
      if (contrastRatio(fill, ground) < 1.5) break;
      const tried = carry(fill);
      if (tried.textReads) return tried;
    }
    return made;
  };
  const pill = (colour: string) => {
    const border = readable(colour, [ground], 3);
    const back = mixColours(border, ground, 0.14);
    return { back, border, text: readable(border, [back], 4.5) };
  };
  return {
    ink: readable(t.ink, [ground], 4.5),
    muted: readable(t.muted, [ground], 4.5),
    tick: readable(mixColours(t.muted, ground, 0.85), [ground], 3),
    outline: readable(mixColours(t.muted, ground, 0.85), [ground], 3),
    bar: {
      normal: carry(quietColour(t, 1)),
      leaf: bar(t.accent),
      slow: bar(t.warn),
      error: bar(t.bad),
    },
    pill: { slow: pill(t.warn), error: pill(t.bad) },
  };
}
