// @vitest-environment node
import { describe, expect, it } from 'vitest';
import palettesJson from '@contracts/palettes.json' with { type: 'json' };
import type { LookView, PaletteTokens } from '../../../api/types';
import { contrastRatio } from '../../../templates/editor/contrast';
import { colourDistance } from './colourDistance';
import { APART, ideaToneOf, tonesOf } from './tones';

const EXTRAS: LookView['extras'] = [
  { name: 'extra-1', colour: '#a21caf', ink: '#ffffff' },
  { name: 'extra-2', colour: '#fde047', ink: '#111827' },
];

const looks = palettesJson.palettes.flatMap(({ name, label, tokens }) =>
  [[], EXTRAS].map((extras) => ({
    name: `${name} with ${extras.length} extras`,
    look: { palette: { name, label, tokens: tokens as PaletteTokens }, extras },
  })),
);

describe('tonesOf', () => {
  it.each(looks)(
    'tonesOf_WhenDrawingEightIdeas_ShouldTellEachApartAndKeepItsNumberReadable ($name)',
    ({ look }) => {
      const tones = tonesOf(look);

      expect(tones).toHaveLength(5);
      for (const [i, a] of tones.entries()) {
        expect(contrastRatio(a.ink, a.colour), a.token).toBeGreaterThanOrEqual(4.5);
        for (const b of tones.slice(i + 1)) {
          expect(
            colourDistance(a.colour, b.colour),
            `${a.token} ${b.token}`,
          ).toBeGreaterThanOrEqual(APART);
        }
      }
      const eight = [0, 1, 2, 3, 4, 5, 6, 7].map((position) =>
        ideaToneOf(tones, look.palette.tokens.card, position),
      );
      expect(new Set(eight.map(({ colour, ringed }) => `${colour} ${ringed}`)).size).toBe(8);
    },
  );

  const cobalt = looks[0].look;

  it('ideaToneOf_WhenAnIdeaIsTheFifthOrLater_ShouldRingIt', () => {
    const ringed = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (position) => ideaToneOf(tonesOf(cobalt), cobalt.palette.tokens.card, position).ringed,
    );

    expect(ringed).toEqual([false, false, false, false, true, true, true, true]);
  });
  const names = (extras: LookView['extras']) => tonesOf({ ...cobalt, extras }).map((t) => t.token);

  it('tonesOf_WhenATemplateHasNoExtras_ShouldUseTheStandInsInOrder', () => {
    expect(names([])).toEqual(['accent', 'dd', 'panel-positive', 'panel-inverse', 'muted']);
  });

  it('tonesOf_WhenATemplateHasSomeExtras_ShouldPutThemAfterTheAccent', () => {
    expect(names(EXTRAS)).toEqual(['accent', 'extra-1', 'extra-2', 'dd', 'panel-positive']);
  });

  it('tonesOf_WhenAStandInIsTooNearATakenColour_ShouldTakeTheNextOne', () => {
    const tokens = { ...cobalt.palette.tokens, dd: cobalt.palette.tokens.accent };

    const tones = tonesOf({ extras: [], palette: { ...cobalt.palette, tokens } });

    expect(tones.map((t) => t.token)).toEqual([
      'accent',
      'panel-positive',
      'panel-inverse',
      'muted',
      'panel-negative',
    ]);
  });
});
