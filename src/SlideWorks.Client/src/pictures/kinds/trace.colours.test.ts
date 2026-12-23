import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import { readDrawTokens } from '../../drawings/tokens';
import { coloursOf } from './trace/colours';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const distance = (a: string, b: string) => {
  const [p, q] = [rgb(a), rgb(b)];
  return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
};

describe('trace colours', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
      const c = coloursOf(t);
      const name = `${palette.label} ${surface}`;

      it(`coloursOf_On${palette.label}${surface}_ShouldShowEveryBarAt1p5AndWriteInkOnItAt4p5`, () => {
        for (const kind of ['normal', 'leaf', 'slow', 'error'] as const) {
          const bar = c.bar[kind];
          expect(
            contrastRatio(bar.fill, t.card),
            `${name} ${kind} bar on the card`,
          ).toBeGreaterThanOrEqual(1.5);
          expect(bar.textReads, `${name} ${kind} bar carries its length`).toBe(true);
          expect(
            contrastRatio(bar.text, bar.fill),
            `${name} ${kind} length`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });

      it(`coloursOf_On${palette.label}${surface}_ShouldKeepTheParentsQuieterThanTheSpansThatMatter`, () => {
        const parent = contrastRatio(c.bar.normal.fill, t.card);
        expect(parent, name).toBeGreaterThanOrEqual(1.5);
        expect(parent, `${name}: parents sit back`).toBeLessThan(2.5);
        for (const kind of ['leaf', 'slow', 'error'] as const)
          expect(contrastRatio(c.bar[kind].fill, t.card), `${name} ${kind}`).toBeGreaterThan(
            parent,
          );
      });

      it(`coloursOf_On${palette.label}${surface}_ShouldDrawSlowFromWarnAndErrorFromBad`, () => {
        expect(distance(c.bar.slow.fill, t.warn), `${name} slow bar`).toBeLessThan(
          distance(c.bar.slow.fill, t.bad),
        );
        expect(distance(c.bar.error.fill, t.bad), `${name} error bar`).toBeLessThan(
          distance(c.bar.error.fill, t.warn),
        );
        expect(distance(c.pill.slow.border, t.warn), `${name} slow pill`).toBeLessThan(
          distance(c.pill.slow.border, t.bad),
        );
        expect(distance(c.pill.error.border, t.bad), `${name} error pill`).toBeLessThan(
          distance(c.pill.error.border, t.warn),
        );
        expect(distance(c.bar.leaf.fill, t.accent), `${name} leaf bar`).toBeLessThan(
          distance(c.bar.leaf.fill, t.warn),
        );
      });

      it(`coloursOf_On${palette.label}${surface}_ShouldReadEveryTextAndPill`, () => {
        const on = (what: string, a: string, b: string, needed: number) =>
          expect(contrastRatio(a, b), `${name} ${what}`).toBeGreaterThanOrEqual(needed);
        on('name', c.ink, t.card, 4.5);
        on('tick label', c.muted, t.card, 4.5);
        on('tick', c.tick, t.card, 3);
        on('comparison outline', c.outline, t.card, 3);
        for (const kind of ['slow', 'error'] as const) {
          on(`${kind} word`, c.pill[kind].text, c.pill[kind].back, 4.5);
          on(`${kind} pill outline`, c.pill[kind].border, t.card, 3);
        }
      });
    }
  }
});
