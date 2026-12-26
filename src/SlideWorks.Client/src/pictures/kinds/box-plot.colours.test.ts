import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { coloursOf } from './box-plot/colours';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

describe('box plot colours', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      it(`coloursOf_On${palette.label}${surface}_ShouldReadAndStandOutOfTheCard`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const c = coloursOf(t);
        for (const name of ['box', 'line', 'lead', 'mark'] as const)
          expect(contrastRatio(c[name], t.card), `${name} shape`).toBeGreaterThanOrEqual(1.5);
        for (const name of ['leadText', 'valueText', 'quietText'] as const)
          expect(contrastRatio(c[name], t.card), `${name} text`).toBeGreaterThanOrEqual(4.5);
        // The highlighted row's name is written in the accent itself.
        expect(contrastRatio(t.accent, t.card), 'name').toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.mark, c.box), 'typical mark').toBeGreaterThanOrEqual(1.5);
        expect(contrastRatio(c.leadMark, c.lead), 'lead mark').toBeGreaterThanOrEqual(1.5);
      });
    }
  }
});
