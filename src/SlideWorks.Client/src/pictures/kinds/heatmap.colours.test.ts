import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { MIN_SPAN, scaleOf, shareOf, textOn } from './heatmap';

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

const cobalt = () =>
  palettes.palettes.find((p) => p.name === 'cobalt')!.tokens as Record<string, string>;

describe('heatmap scale', () => {
  for (const palette of palettes.palettes)
    for (const surface of ['light', 'dark'] as const)
      it(`scaleOf_On${palette.label}${surface}_ShouldKeepTheShadesThatCarryANumber`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const scale = scaleOf(t);
        if (!('shares' in scale)) throw new Error('refused');
        expect(scale.numbers).toBe(true);
        const fills = scale.shares.map((s) => mixColours(t.accent, t.card, s));
        expect(contrastRatio(fills[0]!, fills.at(-1)!)).toBeGreaterThanOrEqual(MIN_SPAN);
      });

  it('scaleOf_WhenTheShadesThatCarryANumberSpanTooLittle_ShouldUseEveryShadeFromTheBarAndWriteNoNumbers', () => {
    const t = readDrawTokens(elementWith({ ...cobalt(), ink: '#57606a' }), 'light');
    const scale = scaleOf(t);
    if (!('shares' in scale)) throw new Error('refused');
    expect(scale.numbers).toBe(false);
    const fills = scale.shares.map((s) => mixColours(t.accent, t.card, s));
    expect(contrastRatio(fills[0]!, t.card)).toBeGreaterThanOrEqual(1.5);
    expect(contrastRatio(fills[0]!, t.card)).toBeLessThan(1.52);
    expect(scale.shares.at(-1)).toBe(1);
    expect(contrastRatio(fills[0]!, fills.at(-1)!)).toBeGreaterThan(MIN_SPAN);
    expect(shareOf(97, 8, 97, t)).toBeGreaterThan(shareOf(8, 8, 97, t) + 0.3);
  });

  it('scaleOf_WhenTheAccentIsTooCloseToTheCard_ShouldRefuseInWordsAboutTheAccent', () => {
    const tokens: Record<string, string> = { ...cobalt(), ink: '#57606a' };
    const teal = scaleOf(readDrawTokens(elementWith({ ...tokens, accent: '#0d9488' }), 'light'));
    expect('shares' in teal && teal.numbers).toBe(false);
    const near = { ...tokens, accent: tokens.card! };
    const scale = scaleOf(readDrawTokens(elementWith(near), 'light'));
    expect('refused' in scale && scale.refused).toContain('accent colour is too close to its card');
  });
});
