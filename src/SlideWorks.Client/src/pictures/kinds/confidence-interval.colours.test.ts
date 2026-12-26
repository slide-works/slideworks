import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { coloursOf } from './confidence-interval/colours';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

describe('confidence-interval colours', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      it(`coloursOf_On${palette.label}${surface}_ShouldReadAndStandOutOfTheCard`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const c = coloursOf(t);
        for (const result of ['better', 'worse', 'none'] as const) {
          expect(contrastRatio(c[result].full, t.card), `${result} disc`).toBeGreaterThanOrEqual(
            1.5,
          );
          expect(contrastRatio(c[result].pale, t.card), `${result} bar`).toBeGreaterThanOrEqual(
            1.5,
          );
          expect(contrastRatio(c[result].text, t.card), `${result} words`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
        expect(c.better.full).not.toBe(c.worse.full);
        expect(contrastRatio(t.ink, t.card), 'line at 0').toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
