// @vitest-environment node
import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import type { DrawTokens } from '../../drawings/tokens';
import { quietColour } from './changeShared';

// The tokens of both surfaces, made as readDrawTokens makes them (drawings/tokens.ts).
const surfaces = (tk: Record<string, string>): Record<string, DrawTokens> => ({
  light: {
    muted: tk['muted'],
    card: tk['card'],
    accent: tk['accent'],
    accentPast: tk['accent-past'],
  } as DrawTokens,
  dark: {
    muted: tk['night-2'],
    card: mixColours(tk['night-ink']!, tk['night']!, 0.07),
    accent: tk['accent-glow'],
    accentPast: mixColours(tk['accent-glow']!, tk['night']!, 0.4),
  } as DrawTokens,
});

describe('quietColour', () => {
  for (const palette of palettes.palettes)
    for (const [surface, t] of Object.entries(surfaces(palette.tokens as Record<string, string>))) {
      it(`quietColour_When${palette.name}On${surface}_ShouldSitBackAndKeepTheSecondSeriesLouderThanTheOthers`, () => {
        const ratio = (rank: number) => contrastRatio(quietColour(t, rank), t.card);
        for (const rank of [0, 1, 2]) {
          // D17: at least 1.5:1 against the card, and quieter than the accent line.
          expect(ratio(rank)).toBeGreaterThanOrEqual(1.5);
          expect(ratio(rank)).toBeLessThan(contrastRatio(t.accent, t.card));
        }
        // D17's order: the second series is louder than the third and fourth.
        expect(ratio(0)).toBeGreaterThan(ratio(1));
        expect(ratio(1)).toBeCloseTo(ratio(2), 6);
      });
    }
});
