import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { shareOf, textOn } from './heatmap';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

const STEPS = 500;

describe('heatmap shades', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      it(`shareOf_On${palette.label}${surface}_ShouldGiveEveryValueAReadableNumberAndNeverReverse`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        let previous = -1;
        for (let k = 0; k <= STEPS; k++) {
          const share = shareOf(k, 0, STEPS, t);
          const fill = mixColours(t.accent, t.card, share);
          expect(
            contrastRatio(textOn(fill, t), fill),
            `number at ${k}/${STEPS}`,
          ).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(fill, t.card), `shade at ${k}/${STEPS}`).toBeGreaterThanOrEqual(1.5);
          expect(share, `order at ${k}/${STEPS}`).toBeGreaterThanOrEqual(previous);
          previous = share;
        }
        expect(shareOf(7, 7, 7, t)).toBe(shareOf(1, 0, 1, t));
        expect(shareOf(1, 0, 1, t)).toBeGreaterThan(shareOf(0, 0, 1, t));
      });
    }
  }
});
