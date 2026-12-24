import type { HighlighterCore } from 'shiki/core';
import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import type { CodeLanguage, Tone } from './types';

// Code colouring with Shiki (SW-1630 C2). Shiki is loaded on first use: the core, the JavaScript regex engine, then
// one dynamic import per language and per theme, so a deck without code never fetches any of it.

export type CodeToken = { content: string; colour?: string };
export type CodeLine = readonly CodeToken[];

type Loaders = {
  readonly theme: (tone: Tone) => Promise<unknown>;
  readonly language: (language: Exclude<CodeLanguage, 'text'>) => Promise<unknown>;
};

const THEMES: Record<Tone, () => Promise<unknown>> = {
  light: () => import('shiki/themes/one-light.mjs'),
  dark: () => import('shiki/themes/night-owl.mjs'),
};

// The Shiki module of each language we draw (the ids in contracts, C1). Written out one by one, so the bundler makes
// one chunk for each and never one for all of Shiki's languages.
const LANGUAGES: Record<Exclude<CodeLanguage, 'text'>, () => Promise<unknown>> = {
  csharp: () => import('shiki/langs/csharp.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  bash: () => import('shiki/langs/shellscript.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  kotlin: () => import('shiki/langs/kotlin.mjs'),
  scala: () => import('shiki/langs/scala.mjs'),
  swift: () => import('shiki/langs/swift.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
};

export const defaultLoaders: Loaders = {
  theme: (tone) => THEMES[tone](),
  language: (language) => LANGUAGES[language](),
};

let core: Promise<HighlighterCore> | undefined;

// One highlighter for the page. A failed start is forgotten, so the next code window tries again.
function highlighterCore(): Promise<HighlighterCore> {
  core ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ]);
    return createHighlighterCore({ engine: createJavaScriptRegexEngine() });
  })().catch((error: unknown) => {
    core = undefined;
    throw error;
  });
  return core;
}

// The colour a token is drawn in: the theme's own, or the replacement in code-theme.json when the theme's colour is
// under 4.5:1 on the window.
export function tokenColour(tone: Tone, colour: string | undefined): string | undefined {
  if (colour === undefined) return undefined;
  const key = colour.slice(0, 7).toLowerCase();
  const replace: Record<string, string> = codeTheme[tone].replace;
  return replace[key] ?? key;
}

// The code as plain lines: every line a single token in the default colour. This is what is drawn before the colours
// arrive and when they fail, at the size and position of the coloured lines.
export function plainLines(text: string): CodeLine[] {
  return text.split('\n').map((line) => [{ content: line }]);
}

// Colours `text` for `language`. The lines are split exactly where `plainLines` splits them, and the tokens of a line
// join back to that line, so the coloured text is the plain text.
export async function highlight(
  text: string,
  language: CodeLanguage,
  tone: Tone,
  loaders: Loaders = defaultLoaders,
): Promise<CodeLine[]> {
  if (language === 'text') return plainLines(text);
  const highlighter = await highlighterCore();
  const theme = codeTheme[tone].theme;
  await Promise.all([
    highlighter.getLoadedThemes().includes(theme)
      ? undefined
      : loaders.theme(tone).then((module) => highlighter.loadTheme(module as never)),
    highlighter.getLoadedLanguages().includes(language)
      ? undefined
      : loaders.language(language).then((module) => highlighter.loadLanguage(module as never)),
  ]);
  const { tokens } = highlighter.codeToTokens(text, { lang: language, theme });
  return tokens.map((line) =>
    line.map((token) => ({ content: token.content, colour: tokenColour(tone, token.color) })),
  );
}
