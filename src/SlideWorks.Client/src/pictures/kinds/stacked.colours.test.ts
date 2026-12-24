import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { stackedOption, type StackedData } from './stacked';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

const data: StackedData = {
  x: ['Jan', 'Feb', 'Mar'],
  series: [
    { name: 'New pipeline', values: [8, 14, 30], highlight: true },
    { name: 'Old pipeline', values: [96, 99, 104] },
    { name: 'By hand', values: [78, 75, 70] },
  ],
};

type Labelled = { data?: { name?: string; label?: { show?: boolean; color?: string } }[] };

describe('stacked colours', () => {
  for (const name of ['cobalt', 'ember', 'plum', 'midnight']) {
    const palette = palettes.palettes.find((p) => p.name === name)!;
    for (const surface of ['light', 'dark'] as const) {
      it(`stackedOption_On${palette.label}${surface}_ShouldWriteTotalsAndNamesAt4Point5OnTheCard`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const option = stackedOption(t, data, 1680, 580);
        const labels = (option.series as unknown as Labelled[])
          .flatMap((s) => s.data ?? [])
          .filter((d) => d.label?.show === true);
        // Two totals and three names.
        expect(labels.map((d) => d.name).length).toBe(5);
        for (const d of labels)
          expect(
            contrastRatio(d.label!.color!, t.card),
            `${palette.label} ${surface}: ${d.name}`,
          ).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
