import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import type { ConfidenceIntervalData } from './confidence-interval';
import { coloursOf } from './confidence-interval/colours';
import { IntervalDrawing } from './confidence-interval/IntervalDrawing';
import { layoutInterval } from './confidence-interval/layout';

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

  const row = (label: string, low: number, high: number) => ({
    label,
    n: 100,
    effect: (low + high) / 2,
    low,
    high,
  });
  const data: ConfidenceIntervalData = {
    of: 'people',
    period: '14 days',
    better: 'up',
    rows: [row('Better', 1, 3), row('Worse', -3, -1), row('Neither', -1, 2)],
  };

  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      it(`IntervalDrawing_On${palette.label}${surface}_ShouldColourEachBarAndDiscByItsResult`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const layout = layoutInterval(data, 1680, 580, 'sans-serif')!;
        const markup = renderToStaticMarkup(
          createElement(IntervalDrawing, { data, width: 1680, height: 580, layout, t }),
        );
        const drawn = new DOMParser().parseFromString(markup, 'text/html');
        // A bar is a pale tone of its disc's colour: that colour mixed with the card, by half or more of it.
        const palesOf = (colour: string) =>
          Array.from({ length: 11 }, (_, i) => mixColours(colour, t.card, 0.5 + i * 0.05)).concat(
            colour,
          );
        for (const [i, colour] of [t.good, t.bad, t.muted].entries()) {
          expect(drawn.querySelector(`[data-disc="${i}"]`)!.getAttribute('fill')).toBe(colour);
          expect(palesOf(colour)).toContain(
            drawn.querySelector(`[data-bar="${i}"]`)!.getAttribute('fill'),
          );
        }
      });
    }
  }
});
