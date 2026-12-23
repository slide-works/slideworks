import palettes from '@contracts/palettes.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { contrastRatio, mixColours } from '../../templates/editor/contrast';
import { QUIET_COLORS } from './geometry';

// The share of muted in the second quiet grey, read back from the CSS the chart uses.
const MIX = /color-mix\(in srgb, var\(--sw-muted\) (\d+)%, var\(--sw-paper\)\)/.exec(
  QUIET_COLORS[1],
)!;
const SHARE = Number(MIX[1]) / 100;

describe.each(palettes.palettes)('chart colours on the $name palette', ({ tokens }) => {
  const paper = tokens.paper;

  it('keeps every quiet grey at 3:1 or more against the slide', () => {
    expect(contrastRatio(tokens.muted, paper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(mixColours(tokens.muted, paper, SHARE), paper)).toBeGreaterThanOrEqual(3);
  });

  it('keeps the highlighted accent at 3:1 or more against the slide, and its name at 4.5:1', () => {
    expect(contrastRatio(tokens.accent, paper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(tokens['accent-dark'], paper)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the highlighted colour apart from the quiet ones', () => {
    expect(contrastRatio(tokens.accent, mixColours(tokens.muted, paper, SHARE))).toBeGreaterThan(
      1.2,
    );
  });
});
