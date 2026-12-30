// @vitest-environment node
import palettesJson from '@contracts/palettes.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';

// Vitest empties CSS imports, so the files are read from disk (as slidesUseTokens.test.ts does).
interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

const midnight = palettesJson.palettes.find((palette) => palette.name === 'midnight')!.tokens;

/** The --sw- tokens of the one rule with this selector, by name without the prefix. */
function tokensOf(selector: string): Record<string, string> {
  const [, ...rules] = read('./tokens.css').split(`${selector} {`);
  expect(rules).toHaveLength(1);
  const body = rules[0]!.slice(0, rules[0]!.indexOf('}'));
  return Object.fromEntries(
    [...body.matchAll(/--sw-([a-z0-9-]+):\s*([^;]+);/g)].map(([, key, value]) => [key, value]),
  );
}

describe('the dark theme of tokens.css', () => {
  it.each([
    ['when the system is dark', ":root:not([data-theme='light'])"],
    ['when a page forces it', ":root[data-theme='dark']"],
  ])('has the Midnight palette’s values %s', (_when, selector) => {
    expect(tokensOf(selector)).toEqual(midnight);
  });

  // Without it, a computer set to dark would turn the app's default colours dark.
  it.each(['../../index.html', '../../playwright/index.html'])('is off in %s', (page) => {
    expect(read(page)).toMatch(/<html[^>]* data-theme="light"/);
  });
});
