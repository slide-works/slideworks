import type { DrawTokens } from '../../../drawings/tokens';
import { mixColours } from '../../../templates/editor/contrast';
import { inkOn, readable } from '../timeShared';

export type BarColours = { fill: string; text: string; textReads: boolean };
export type TraceColours = {
  ground: string;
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
// at 3:1, text at 4.5:1 on whatever it is set on.
export function coloursOf(t: DrawTokens): TraceColours {
  const ground = t.card;
  const bar = (colour: string): BarColours => {
    const fill = readable(colour, [ground], 3);
    const { ink, ok } = inkOn(fill, [t.ink, t.card, t.paper], 4.5);
    return { fill, text: ink, textReads: ok };
  };
  const pill = (colour: string) => {
    const border = readable(colour, [ground], 3);
    const back = mixColours(border, ground, 0.14);
    return { back, border, text: readable(border, [back], 4.5) };
  };
  return {
    ground,
    ink: readable(t.ink, [ground], 4.5),
    muted: readable(t.muted, [ground], 4.5),
    tick: readable(mixColours(t.muted, ground, 0.85), [ground], 3),
    outline: readable(mixColours(t.muted, ground, 0.85), [ground], 3),
    bar: {
      normal: bar(mixColours(t.muted, ground, 0.6)),
      leaf: bar(t.accent),
      slow: bar(t.warn),
      error: bar(t.bad),
    },
    pill: { slow: pill(t.warn), error: pill(t.bad) },
  };
}
