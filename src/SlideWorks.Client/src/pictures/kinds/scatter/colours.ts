import { nearestPassing } from '../../../templates/editor/contrast';
import type { DrawTokens } from '../../../drawings/tokens';

export type ScatterColours = {
  // The group that is singled out.
  lit: string;
  litText: string;
  // A quiet circle or square, and the square's edge.
  quiet: string;
  edge: string;
  // A quiet triangle: a smaller shape, so a stronger tone.
  triangle: string;
  grid: string;
  trend: string;
  ring: string;
  nameText: string;
  tickText: string;
  card: string;
};

// Marks at 1.5:1 on the card or more. The quiet tone is the accent's past tint, moved only if the card can't carry it.
export function coloursOf(t: DrawTokens): ScatterColours {
  return {
    lit: t.accent,
    litText: t.accent,
    quiet: nearestPassing(t.accentPast, t.card, 1.5) ?? t.muted,
    edge: t.accent,
    triangle: t.muted,
    grid: t.grid,
    trend: t.muted,
    ring: t.ink,
    nameText: t.ink,
    tickText: t.muted,
    card: t.card,
  };
}
