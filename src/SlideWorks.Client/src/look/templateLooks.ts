import type { LooksPalette, LooksTemplate, LooksView } from '../api/types';

// The palette a template starts with: the one it locks, else the catalogue's default.
// A template's own palette is listed under this reserved name, and GET /api/looks carries no tokens for it, so
// its preview is drawn with the default palette's (TODO: draw it in the template's own palette once the row carries it).
export function paletteFor(looks: LooksView, template: LooksTemplate): LooksPalette | undefined {
  const fallback = looks.palettes.find((palette) => palette.isDefault);
  if (template.lockedPalette === null) return fallback;
  return looks.palettes.find((palette) => palette.name === template.lockedPalette) ?? fallback;
}

// The caller's own templates first, then those shared with them, then the built-ins; each keeps the server's order.
export function inGroups(templates: LooksTemplate[]): LooksTemplate[] {
  const own = templates.filter((entry) => !entry.builtIn && entry.owner === null);
  const shared = templates.filter((entry) => !entry.builtIn && entry.owner !== null);
  return [...own, ...shared, ...templates.filter((entry) => entry.builtIn)];
}
