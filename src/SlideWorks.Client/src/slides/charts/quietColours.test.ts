import palettes from '@contracts/palettes.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { QUIET_COLORS } from './geometry';

// The share of a token in each quiet colour, read back from the CSS the chart uses.
function mixOf(css: string, token: string): number {
  const found = new RegExp(
    `color-mix\\(in srgb, var\\(--sw-${token}\\) (\\d+)%, var\\(--sw-paper\\)\\)`,
  ).exec(css);
  if (found === null) throw new Error(`${css} is not a mix of ${token} and paper`);
  return Number(found[1]) / 100;
}

const TINT = mixOf(QUIET_COLORS[0], 'accent');
const GREY = mixOf(QUIET_COLORS[1], 'muted');

// D17: the quiet series are pale, as on the sheet. Their names and numbers are full-contrast text.
describe.each(palettes.palettes)('chart colours on the $name palette', ({ tokens }) => {
  const paper = tokens.paper;
  const tint = mixColours(tokens.accent, paper, TINT);
  const grey = mixColours(tokens.muted, paper, GREY);

  it('keeps the quiet accent tint and the quiet grey at 1.5:1 or more against the slide', () => {
    expect(contrastRatio(tint, paper)).toBeGreaterThanOrEqual(1.5);
    expect(contrastRatio(grey, paper)).toBeGreaterThanOrEqual(1.5);
  });

  it('keeps the quiet colours paler than the highlighted accent, which stays at 3:1', () => {
    expect(contrastRatio(tokens.accent, paper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(tokens.accent, tint)).toBeGreaterThan(2);
    expect(contrastRatio(tokens.accent, paper)).toBeGreaterThan(contrastRatio(tint, paper));
    expect(contrastRatio(tokens.accent, paper)).toBeGreaterThan(contrastRatio(grey, paper));
  });

  it('keeps the names readable: the highlighted one at 4.5:1 and the quiet ones in muted text at 4.5:1', () => {
    expect(contrastRatio(tokens['accent-dark'], paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokens.muted, paper)).toBeGreaterThanOrEqual(4.5);
  });
});
