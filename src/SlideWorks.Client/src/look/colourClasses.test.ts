// @vitest-environment node
import { describe, expect, it } from 'vitest';

// A colour class Tailwind doesn't know draws nothing and fails silently. This reads the colours from index.css's
// @theme and names every class in the client that asks for any other one.
// Vitest empties CSS imports and the client has no Node types: see slidesUseTokens.test.ts.
interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const srcDir = new URL('../', import.meta.url);
const read = (file: string) => fs.readFileSync(new URL(file, srcDir), 'utf8');

const theme = [...read('index.css').matchAll(/--color-([a-z0-9-]+)\s*:/g)].map(([, name]) => name);

// Tailwind's own colours, which the theme leaves in place.
const HUES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const BUILT_IN = new RegExp(`^(white|black|transparent|current|inherit|(${HUES})-\\d{2,3})$`);

// What else follows these prefixes: sizes, sides, styles and alignment.
const NOT_A_COLOUR: Record<string, RegExp> = {
  text: /^(xs|sm|base|lg|[2-9]?xl|meta|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|shadow(-(2xs|xs|sm|md|lg|none))?)$/,
  bg: /^(none|clip-.+|origin-.+|cover|contain|center|(top|bottom)(-(left|right))?|left|right|repeat.*|no-repeat|fixed|local|scroll|linear-.+|gradient-.+|radial.*|conic.*|blend-.+)$/,
  border:
    /^(box|[xytrblse]|[xytrblse]-\d+|\d+|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing-.+)$/,
  divide: /^([xy]|[xy]-\d+|[xy]-reverse|solid|dashed|dotted|double|none)$/,
  outline: /^(none|hidden|\d+|solid|dashed|dotted|double|offset-\d+)$/,
  ring: /^(\d+|inset|offset-\d+)$/,
  fill: /^none$/,
  stroke: /^(none|\d+)$/,
  decoration: /^(solid|double|dotted|dashed|wavy|auto|from-font|slice|clone|\d+)$/,
  shadow: /^(none|2xs|xs|sm|md|lg|xl|2xl|inner)$/,
  accent: /^auto$/,
  from: /^none$/,
  via: /^none$/,
  to: /^none$/,
};

const CLASS =
  /(?<=[\s"'`:!])(bg|text|border(?:-[xytrblse])?|divide|outline|ring(?:-offset)?|fill|stroke|placeholder|caret|decoration|accent|shadow|from|via|to)-([a-z][a-z0-9-]*)(?:\/(?:\d+|\[[^\]\s]*\]|\([^)\s]*\)))?(?=[\s"'`!]|\$\{)/g;

// The slides' own tokens: a bare 'accent-glow' in a list names one of these, it isn't a class.
const slideTokens = [...read('theme/tokens.css').matchAll(/--sw-([a-z0-9-]+)\s*:/g)].map(
  ([, name]) => name,
);

// Comments are prose and test ids are names: neither draws anything. Strings are matched first, so a "/*" inside one
// opens no comment. Line breaks stay, for the line numbers.
const STRING_OR_COMMENT =
  /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|\/\/.*/g;
const TEST_ID = /\b(?:data-testid|testId)=(?:"[^"]*"|\{'[^']*'\})/g;
const classText = (source: string) =>
  source
    .replace(STRING_OR_COMMENT, (found, string) => string ?? found.replace(/[^\n]/g, ''))
    .replace(TEST_ID, '');

/** Every class in a source file that names a colour nothing defines, as "line: class". */
function undefinedColoursIn(source: string): string[] {
  const text = classText(source);
  return [...text.matchAll(CLASS)].flatMap((match) => {
    const [found, prefix, name] = match;
    const family = prefix.startsWith('border') ? 'border' : prefix.split('-')[0];
    if (theme.includes(name) || BUILT_IN.test(name) || NOT_A_COLOUR[family]?.test(name)) return [];
    if (theme.includes(found) || slideTokens.includes(found)) return [];
    return [`${text.slice(0, match.index).split('\n').length}: ${found}`];
  });
}

const files = fs
  .readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file) || file === 'index.css')
  .filter((file) => !/(\.(spec|test|fixtures|helpers)\.[a-z]+|testIds\.ts)$/.test(file));

describe('colour classes', () => {
  it('reads the theme and scans the client', () => {
    expect(theme).toContain('accent-soft');
    expect(files).toContain('templates/editor/TemplateEditor.tsx');
  });

  it('uses no colour that the theme and Tailwind do not define', () => {
    const unknown = files.flatMap((file) =>
      undefinedColoursIn(read(file)).map((found) => `${file}:${found}`),
    );
    expect(unknown).toEqual([]);
  });

  it.each([
    ['a background', '<p className="bg-good-soft p-3">', 'bg-good-soft'],
    ['a text colour after a variant', "const c = 'hover:text-bad-ink';", 'text-bad-ink'],
    ['one side of a border', '<div className={`border-r border-line`}>', 'border-line'],
    ['a colour with an opacity', '<div className="bg-surface/50">', 'bg-surface'],
    ['a bracketed opacity', '<div className="bg-line/[.06]">', 'bg-line'],
    ['an accent colour', '<input className="accent-brand" />', 'accent-brand'],
    ['a shadow colour', '<div className="shadow-brand/40">', 'shadow-brand'],
    ['a gradient start', '<div className="from-brand">', 'from-brand'],
    ['a gradient middle', '<div className="via-brand">', 'via-brand'],
    ['a gradient end', '<div className="to-brand">', 'to-brand'],
  ])('finds %s', (_form, source, name) => {
    expect(undefinedColoursIn(source).join()).toContain(name);
  });

  it.each([
    ['theme colours', 'className="bg-accent-soft text-ink-muted border-edge-strong"'],
    ['built-in colours', 'className="bg-white/10 text-slate-200 border-transparent"'],
    ['other utilities', 'className="text-meta text-center border-t-2 border-dashed ring-1"'],
    ['token values', 'className="bg-(--sw-accent) text-[#fff]"'],
    ['no fill or stroke', 'className="fill-none stroke-none"'],
    ['a decoration style', 'className="underline decoration-dotted"'],
    ['a text shadow', 'className="text-shadow-sm"'],
    ['a background position', 'className="bg-top-left"'],
    ['words in a comment', '// The text-only note.\n/* A to-do, from-scratch */'],
    ['test ids', `<p data-testid="text-part" /><Row testId={'to-dark'} />`],
    ['slide token names', "const names = ['accent-glow', 'accent-dark'];"],
  ])('accepts %s', (_form, source) => {
    expect(undefinedColoursIn(source)).toEqual([]);
  });
});
