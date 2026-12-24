import { describe, expect, it, vi } from 'vitest';
import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { highlight, plainLines, tokenColour } from './highlight';
import { CODE_LANGUAGES, type CodeLanguage } from './types';

const joined = (lines: readonly (readonly { content: string }[])[]) =>
  lines.map((line) => line.map((token) => token.content).join(''));

const CSHARP =
  'public async Task<Rate> GetRate(int id)\n{\n    return await cache.GetAsync(id);\n}';

describe('highlight', () => {
  it('colours C# and keeps every line as it was written', async () => {
    const lines = await highlight(CSHARP, 'csharp', 'light');
    expect(joined(lines)).toEqual(CSHARP.split('\n'));
    const colours = new Set(lines.flat().map((token) => token.colour));
    expect(colours.size).toBeGreaterThan(2);
  });

  it.each(CODE_LANGUAGES)('loads %s and gives back the text it was given', async (language) => {
    const text = 'a = 1\n\nb = "two" // c';
    const lines = await highlight(text, language, 'dark');
    expect(joined(lines)).toEqual(text.split('\n'));
  });

  it('draws text with no colours at all', async () => {
    const lines = await highlight('SELECT 1', 'text', 'light');
    expect(lines).toEqual(plainLines('SELECT 1'));
    expect(lines.flat().every((token) => token.colour === undefined)).toBe(true);
  });

  it('keeps a line of markup as text', async () => {
    const text = '</span><img src=x onerror=alert(1)>';
    const lines = await highlight(text, 'html', 'light');
    expect(joined(lines)).toEqual([text]);
  });

  it('keeps an empty line, and a trailing one', async () => {
    const text = 'a\n\n\nb\n';
    const lines = await highlight(text, 'typescript', 'light');
    expect(lines).toHaveLength(5);
    expect(joined(lines)).toEqual(['a', '', '', 'b', '']);
    expect(plainLines(text)).toHaveLength(5);
  });

  it('refuses when a language chunk fails to load, and leaves it to the caller', async () => {
    // A fresh module, so no earlier test has loaded the language.
    vi.resetModules();
    const fresh = await import('./highlight');
    const loaders = {
      ...fresh.defaultLoaders,
      language: () => Promise.reject(new Error('chunk failed to load')),
    };
    await expect(fresh.highlight('fn main() {}', 'rust', 'light', loaders)).rejects.toThrow(
      'chunk failed to load',
    );
  });

  it('uses the replacement colour where the theme colour is under the bar', () => {
    const [from, to] = Object.entries(codeTheme.light.replace)[0]!;
    expect(tokenColour('light', from.toUpperCase())).toBe(to);
    expect(tokenColour('light', `${from}ff`)).toBe(to);
    expect(tokenColour('light', '#123456')).toBe('#123456');
    expect(tokenColour('light', undefined)).toBeUndefined();
  });

  it('never gives a token a colour that is under the bar on its window', async () => {
    const colours = new Set<string>();
    for (const tone of ['light', 'dark'] as const) {
      const samples: Record<CodeLanguage, string> = Object.fromEntries(
        CODE_LANGUAGES.map((l) => [l, '// c\nconst a = 1; "s" /* x */ <b>']),
      ) as Record<CodeLanguage, string>;
      for (const language of CODE_LANGUAGES) {
        for (const line of await highlight(samples[language], language, tone))
          for (const token of line) if (token.colour) colours.add(`${tone}${token.colour}`);
      }
    }
    const replaced = new Set<string>();
    for (const tone of ['light', 'dark'] as const)
      for (const from of Object.keys(codeTheme[tone].replace)) replaced.add(`${tone}${from}`);
    expect([...colours].filter((c) => replaced.has(c))).toEqual([]);
  });
});
