import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { contrastRatio, mixColours, ratioText } from '../templates/editor/contrast';
import { tokenColour } from './highlight';
import { readDrawTokens, windowMarks } from './tokens';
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

type Palette = { name: string; tokens: Record<string, string> };
const PALETTES = palettes.palettes as unknown as Palette[];

// The marks the window really draws with: the tokens read from an element that carries the palette, as CodeWindow
// reads them, then windowMarks(). The test shares no formula with the css.
function marksOf(palette: Palette, tone: Tone) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(palette.tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return windowMarks(readDrawTokens(element, tone), tone);
}

// Every ground a token can sit on: the window, and a line tinted added, removed or lit.
function grounds(palette: Palette, tone: Tone): Record<string, string> {
  const { ground, tints } = codeTheme[tone];
  const marks = marksOf(palette, tone);
  // A line that is added or removed and lit shows the added or removed tint only (CodeWindow.css).
  return {
    window: ground,
    added: mixColours(marks.good, ground, tints.added / 100),
    removed: mixColours(marks.bad, ground, tints.removed / 100),
    lit: mixColours(marks.accent, ground, tints.lit / 100),
  };
}

describe.each(['light', 'dark'] as const)('the %s code theme', (tone) => {
  describe.each(PALETTES)('on the $name palette', (palette) => {
    it('draws every token colour at 4.5:1 or more on every ground it can sit on', async () => {
      const failures: string[] = [];
      for (const colour of await themeColours(tone)) {
        const drawn = tokenColour(tone, colour)!;
        for (const [name, ground] of Object.entries(grounds(palette, tone))) {
          const ratio = contrastRatio(drawn, ground);
          if (ratio < 4.5)
            failures.push(`${colour} drawn as ${drawn} on ${name}: ${ratioText(ratio)}`);
        }
      }
      expect(failures).toEqual([]);
    });

    it('draws the signs at 4.5:1 on their tint and the bars at 3:1 on the window', () => {
      const { ground, tints } = codeTheme[tone];
      const marks = marksOf(palette, tone);
      const sign = (colour: string, tint: number) =>
        contrastRatio(colour, mixColours(colour, ground, tint / 100));
      expect(sign(marks.good, tints.added), 'plus').toBeGreaterThanOrEqual(4.5);
      expect(sign(marks.bad, tints.removed), 'minus').toBeGreaterThanOrEqual(4.5);
      for (const name of ['good', 'bad', 'accent'] as const)
        expect(contrastRatio(marks[name], ground), `${name} bar`).toBeGreaterThanOrEqual(3);
    });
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

  it('tints the dark window less than the light one, so the colours still read on it', () => {
    expect(codeTheme.dark.tints).toEqual({ added: 10, removed: 13, lit: 13 });
  });
});
