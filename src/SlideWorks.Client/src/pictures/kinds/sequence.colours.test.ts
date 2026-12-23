import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio, nearestPassing, relativeLuminance } from '../../templates/editor/contrast';
import { readDrawTokens, windowToneFor } from '../../drawings/tokens';
import { coloursOf, messageColours } from './sequence/colours';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

// The colour moved the least that reads on the card: what the picture is expected to use.
const reads = (colour: string, card: string, needed: number) =>
  nearestPassing(colour, card, needed) ?? colour;

describe('sequence colours', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
      const c = coloursOf(t);
      const name = `${palette.label} ${surface}`;

      it(`coloursOf_On${palette.label}${surface}_ShouldReadOnTheCard`, () => {
        const on = (what: string, colour: string, needed: number) =>
          expect(contrastRatio(colour, t.card), what).toBeGreaterThanOrEqual(needed);
        on('arrow', c.line, 3);
        on('highlighted arrow', c.accentLine, 3);
        on('text', c.text, 4.5);
        on('reply text', c.reply, 4.5);
        on('highlighted text', c.accentText, 4.5);
        on('lifeline', c.lifeline, 1.5);
        on('outline of an activation bar', c.barLine, 1.5);
        expect(
          contrastRatio(c.barLine, t.card),
          'the bar outline stays behind the arrows',
        ).toBeLessThan(2.05);
        expect(contrastRatio(c.barLine, t.card)).toBeLessThan(contrastRatio(c.line, t.card));
      });

      it(`messageColours_On${palette.label}${surface}_ShouldDrawAHighlightInTheAccentAndARepliesInMuted`, () => {
        // The accent, not good or bad: each is told from the others by its own distance from the palette's accent.
        const call = messageColours(c, {});
        const light = messageColours(c, { highlight: true });
        const reply = messageColours(c, { kind: 'reply' });
        expect(light.line, name).toBe(reads(t.accent, t.card, 3));
        expect(light.text, name).toBe(reads(t.accent, t.card, 4.5));
        expect(call.line, name).toBe(c.line);
        expect(call.text, name).toBe(c.text);
        expect(reply.text, name).toBe(reads(t.muted, t.card, 4.5));
        expect(reply.line, name).toBe(c.line);
        expect(light.line).not.toBe(reads(t.good, t.card, 3));
        expect(light.line).not.toBe(reads(t.bad, t.card, 3));
      });

      it(`coloursOf_On${palette.label}${surface}_ShouldLiftTheBarsAwayFromTheCardsOwnBrightness`, () => {
        // Whatever the surface said, a dark card gets a lighter bar and a light card a darker one.
        const lighter = relativeLuminance(c.barFill)! > relativeLuminance(t.card)!;
        expect(lighter, `${name}: card ${t.card}, bar ${c.barFill}`).toBe(
          windowToneFor(t.card) === 'dark',
        );
      });
    }
  }
});
