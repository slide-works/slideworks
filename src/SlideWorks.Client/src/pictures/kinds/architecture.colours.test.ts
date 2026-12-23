import { describe, expect, it } from 'vitest';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio, relativeLuminance } from '../../templates/editor/contrast';
import { readDrawTokens, windowToneFor } from '../../drawings/tokens';
import { coloursOf } from './architecture/colours';

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

describe('architecture colours', () => {
  for (const palette of palettes.palettes) {
    for (const surface of ['light', 'dark'] as const) {
      it(`coloursOf_On${palette.label}${surface}_ShouldReadAndStandOutOfTheGround`, () => {
        const t = readDrawTokens(elementWith(palette.tokens as Record<string, string>), surface);
        const c = coloursOf(t);
        const inside = (name: string, ratio: number, a: string, b: string) =>
          expect(contrastRatio(a, b), name).toBeGreaterThanOrEqual(ratio);
        for (const tone of ['normal', 'accent', 'quiet'] as const) {
          const card = c.card[tone];
          inside(`${tone} name`, 4.5, card.label, card.fill);
          inside(`${tone} detail`, 4.5, card.detail, card.fill);
          inside(`${tone} icon`, 3, card.icon, card.tile);
        }
        inside('arrow on the ground', 3, c.line, c.ground);
        inside('arrow in a group', 3, c.line, c.frame);
        inside('arrow label', 4.5, c.edgeText.plain, c.ground);
        inside('arrow label in a group', 4.5, c.edgeText.framed, c.frame);
        inside('group title', 4.5, c.frameLabel, c.frame);
        // A normal card is told apart from the ground and from a group's frame, not the same colour or a hole in it.
        expect(c.card.normal.fill).not.toBe(c.frame);
        // On a dark ground (Midnight's normal slides too) the card is lifted above the ground and lighter than the frame
        // it sits in, not a hole in it.
        if (windowToneFor(c.ground) === 'dark') {
          expect(c.card.normal.fill).not.toBe(c.ground);
          expect(contrastRatio(c.card.normal.fill, c.frame)).toBeGreaterThan(1.02);
          expect(relativeLuminance(c.card.normal.fill)!).toBeGreaterThan(
            relativeLuminance(c.frame)!,
          );
        }
      });
    }
  }
});
