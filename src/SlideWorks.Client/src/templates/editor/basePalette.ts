import palettesJson from '@contracts/palettes.json' with { type: 'json' };
import type { LookPalette } from '../../api/types';

// The palette a template that brings none draws in: the catalogue's default.
export const BASE_PALETTE: LookPalette = (() => {
  const palette = palettesJson.palettes.find((candidate) => candidate.isDefault);
  if (!palette) throw new Error('No default palette in palettes.json');
  return {
    name: palette.name,
    label: palette.label,
    tokens: palette.tokens as LookPalette['tokens'],
  };
})();
