import type { DrawTokens } from '../../../drawings/tokens';
import { contrastRatio, mixColours, nearestPassing } from '../../../templates/editor/contrast';
import { windowToneFor } from '../../../drawings/tokens';

// A colour moved the least that reads at `needed`:1 on every ground given. Nothing is hidden when none can: the colour
// comes back as it was.
function readable(colour: string, grounds: string[], needed: number): string {
  let current = colour;
  for (const ground of grounds) current = nearestPassing(current, ground, needed) ?? current;
  return current;
}

export type CardColours = {
  fill: string;
  border: string;
  borderStyle: 'solid' | 'dashed';
  label: string;
  detail: string;
  tile: string;
  icon: string;
  lift: boolean;
};

export type DiagramColours = {
  ground: string;
  frame: string;
  frameLabel: string;
  line: string;
  // The text of an arrow's label, and the ground it is drawn on, by whether it is inside a group frame.
  edgeText: { plain: string; framed: string };
  card: Record<'normal' | 'accent' | 'quiet', CardColours>;
};

// Every colour of the diagram, made from the card's real colour and the look's tokens, so it reads on all four palettes,
// on the light surface and on the dark one. The picture sits on the card colour; a group frame is a tint of the ink
// over it.
export function coloursOf(t: DrawTokens): DiagramColours {
  const ground = t.card;
  const frame = mixColours(t.ink, ground, 0.055);
  // On a dark ground a card has the ground's own colour and is darker than a group's frame, so it reads as a hole: it is
  // lifted above both, from the ink, so it stands out of the ground and out of a frame. On a light ground the card is
  // lighter than both already.
  const dark = windowToneFor(ground) === 'dark';
  const cardFill = dark ? mixColours(t.ink, ground, 0.1) : ground;
  const quietFill = mixColours(t.ink, ground, dark ? 0.07 : 0.025);
  const accentText =
    contrastRatio(t.card, t.accent) >= contrastRatio(t.ink, t.accent) ? t.card : t.ink;
  const tileFill = mixColours(t.accent, cardFill, 0.12);
  const quietTile = mixColours(t.muted, quietFill, 0.14);
  return {
    ground,
    frame,
    frameLabel: readable(t.muted, [frame], 4.5),
    line: readable(mixColours(t.muted, ground, 0.85), [ground, frame], 3),
    edgeText: { plain: readable(t.muted, [ground], 4.5), framed: readable(t.muted, [frame], 4.5) },
    card: {
      normal: {
        fill: cardFill,
        border: dark ? mixColours(t.ink, ground, 0.22) : t.grid,
        borderStyle: 'solid',
        label: readable(t.ink, [cardFill], 4.5),
        detail: readable(t.muted, [cardFill], 4.5),
        tile: tileFill,
        icon: readable(t.accent, [tileFill], 3),
        lift: true,
      },
      accent: {
        fill: t.accent,
        border: t.accent,
        borderStyle: 'solid',
        label: accentText,
        detail: readable(mixColours(accentText, t.accent, 0.85), [t.accent], 4.5),
        tile: mixColours(accentText, t.accent, 0.2),
        icon: accentText,
        lift: true,
      },
      quiet: {
        fill: quietFill,
        border: mixColours(t.muted, ground, 0.55),
        borderStyle: 'dashed',
        label: readable(t.muted, [quietFill], 4.5),
        detail: readable(t.muted, [quietFill], 4.5),
        tile: quietTile,
        icon: readable(t.muted, [quietTile], 3),
        lift: false,
      },
    },
  };
}
