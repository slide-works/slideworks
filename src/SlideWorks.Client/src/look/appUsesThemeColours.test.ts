// @vitest-environment node
import { describe, expect, it } from 'vitest';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const srcDir = new URL('../', import.meta.url);

// The app takes its colours from the theme in index.css (bg-panel, text-ink, border-edge); see design/README.md.
// These draw on a dark screen, or work with colours as data. A new folder is not added here to make the test pass.
const MAY_USE_LITERALS = [
  'countdown/',
  'deckFiles/guest/',
  'deckFiles/handout/',
  'guest/',
  'openResponses/',
  'player/',
  'polls/',
  'presentation/',
  'qa/',
  'questions/',
  'quickPolls/guest/',
  'quickPolls/presenter/',
  'quickPolls/remote/',
  'quiz/',
  'remote/',
  'test-support/',
  'wheel/presenter/',
  'wheel/remote/',
  'checks/contrast.ts',
  'components/Avatar.tsx',
  'live/LiveChip.tsx',
  'pages/PlayerPage.tsx',
  'pages/PresenterPage.tsx',
  'pages/RemotePickPage.tsx',
  'previews/testing/stubPreviewApi.ts',
  'qr/QrCode.tsx',
  'templates/editor/contrast.ts',
  'templates/editor/tabs/PaletteTab.tsx',
  'templates/review/contrast.ts',
  'templates/slideTypes/samplePicture.ts',
];
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

const files = fs
  .readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.(spec|test|fixtures|helpers)\.tsx?$/.test(file));
const withLiterals = files.filter((file) =>
  LITERAL.test(fs.readFileSync(new URL(file, srcDir), 'utf8')),
);

describe('the app uses theme colours', () => {
  it('has no colour literal outside the listed files and folders', () => {
    expect(files).toContain('feedback/FeedbackThreadRow.tsx');
    expect(
      withLiterals.filter((file) => !MAY_USE_LITERALS.some((start) => file.startsWith(start))),
    ).toEqual([]);
  });

  it('lists only places that still have one', () => {
    expect(
      MAY_USE_LITERALS.filter((start) => !withLiterals.some((file) => file.startsWith(start))),
    ).toEqual([]);
  });
});
