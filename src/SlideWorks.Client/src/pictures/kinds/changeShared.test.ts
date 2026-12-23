// @vitest-environment node
import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import type { DrawTokens } from '../../drawings/tokens';
import { quietColour } from './changeShared';

describe('quietColour', () => {
  for (const palette of palettes.palettes) {
    it(`quietColour_When${palette.name}_ShouldSitBackFromTheAccentAndStayOnTheCard`, () => {
      const tk = palette.tokens as Record<string, string>;
      const t = {
        muted: tk['muted'],
        card: tk['card'],
        accent: tk['accent'],
        accentPast: tk['accent-past'],
      } as DrawTokens;
      for (const rank of [0, 1]) {
        const colour = quietColour(t, rank);
        // D17: at least 1.5:1 against the card, and quieter than the accent line.
        expect(contrastRatio(colour, t.card)).toBeGreaterThanOrEqual(1.5);
        expect(contrastRatio(colour, t.card)).toBeLessThan(contrastRatio(t.accent, t.card));
      }
    });
  }
});
