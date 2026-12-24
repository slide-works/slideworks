import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { coloursOf } from './waterfall';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

describe('waterfall colours', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      it(`coloursOf_On${palette.label}${surface}_ShouldReadAndStandOutOfTheCard`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const c = coloursOf(t);
        for (const name of ['start', 'end', 'good', 'bad', 'none', 'line'] as const)
          expect(contrastRatio(c[name], t.card), `${name} shape`).toBeGreaterThanOrEqual(1.5);
        for (const name of ['goodText', 'badText', 'noneText', 'valueText', 'nameText'] as const)
          expect(contrastRatio(c[name], t.card), `${name} text`).toBeGreaterThanOrEqual(4.5);
        expect(c.good).toBe(t.good);
        expect(c.bad).toBe(t.bad);
        expect(c.end).toBe(t.accent);
        expect(c.good).not.toBe(c.bad);
        expect(c.start).not.toBe(c.end);
      });
    }
  }
});
