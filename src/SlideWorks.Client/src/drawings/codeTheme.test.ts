import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { contrastRatio, mixColours, ratioText } from '../templates/editor/contrast';
import { tokenColour } from './highlight';
import type { Tone } from './types';

// The colours each of Shiki's two themes can draw: every foreground in its token rules, and its default.
type ThemeJson = { fg?: string; tokenColors?: { settings: { foreground?: string } }[] };
async function themeColours(tone: Tone): Promise<string[]> {
  const module =
    tone === 'light'
      ? await import('shiki/themes/one-light.mjs')
      : await import('shiki/themes/night-owl.mjs');
  const theme = module.default as unknown as ThemeJson;
  const found = new Set<string>();
  for (const rule of theme.tokenColors ?? []) {
    const colour = rule.settings.foreground;
    if (colour && /^#[0-9a-f]{6}/i.test(colour)) found.add(colour.slice(0, 7).toLowerCase());
  }
  found.add(codeTheme[tone].ink);
  return [...found];
}

const cobalt = palettes.palettes.find((p) => p.isDefault)!.tokens as Record<string, string>;

// Every ground a token can sit on: the window, and a line tinted added, removed or lit.
function grounds(tone: Tone): Record<string, string> {
  const { ground, tints } = codeTheme[tone];
  const added = mixColours(cobalt.good!, ground, tints.added / 100);
  const removed = mixColours(cobalt.bad!, ground, tints.removed / 100);
  // A line that is added or removed and lit shows the added or removed tint only (CodeWindow.css).
  return {
    window: ground,
    added,
    removed,
    lit: mixColours(cobalt.accent!, ground, tints.lit / 100),
  };
}

describe.each(['light', 'dark'] as const)('the %s code theme', (tone) => {
  it('draws every token colour at 4.5:1 or more on every ground it can sit on', async () => {
    const failures: string[] = [];
    for (const colour of await themeColours(tone)) {
      const drawn = tokenColour(tone, colour)!;
      for (const [name, ground] of Object.entries(grounds(tone))) {
        const ratio = contrastRatio(drawn, ground);
        if (ratio < 4.5)
          failures.push(`${colour} drawn as ${drawn} on ${name}: ${ratioText(ratio)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('replaces only colours the theme has, each by a colour that passes', async () => {
    const own = await themeColours(tone);
    const replaced = Object.keys(codeTheme[tone].replace);
    expect(replaced.filter((colour) => !own.includes(colour))).toEqual([]);
    for (const colour of replaced)
      expect(codeTheme[tone].replace[colour as never]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('draws the bar text at 4.5:1 or more on the window', () => {
    const { barText, ground } = codeTheme[tone];
    expect(contrastRatio(barText, ground)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the window', () => {
  it('takes snipgrapher’s measurements', () => {
    expect(codeTheme.dots).toEqual(['#ff5f57', '#febc2e', '#28c840']);
    expect(codeTheme.radius).toBe(14);
    expect(codeTheme.light.ground).toBe('#fafafa');
    expect(codeTheme.dark.ground).toBe('#011627');
  });
});
