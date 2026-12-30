// @vitest-environment node
import { expect, it } from 'vitest';

// The client has no Node types, hence the calls typed here (as in test-support/testIdsHavePageObjects.test.ts).
interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const src = new URL('../', import.meta.url);

const sources = fs
  .readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !/\.(spec|test)\.tsx?$/.test(path))
  .filter((path) => !path.startsWith('feedback/') && !path.includes('test-support/'));

const importersOf = (module: RegExp) =>
  sources.filter((path) => module.test(fs.readFileSync(new URL(path, src), 'utf8'))).sort();

// Feedback comes before a talk and is no part of it (SW-2070). The presenter window, the phone remote, the speaker view
// and the guests' pages must never show it, so only the player, which takes it away while live, and the owner's deck
// page may use it.
it('only the player and the deck page use feedback', () => {
  expect(importersOf(/from '[^']*\/feedback\/[^']+'/)).toEqual([
    'pages/DeckPage.tsx',
    'pages/deck/SlideDialog.tsx',
    'pages/deck/SlideGrid.tsx',
    'pages/deck/SlideThumb.tsx',
    'pages/deck/feedback/AuthorFeedbackPanel.tsx',
    'player/FeedbackPanel.tsx',
    'player/Player.tsx',
  ]);
});

it('only the player page mounts the player', () => {
  expect(importersOf(/import \{[^}]*\bPlayer\b[^}]*\} from '[^']*\/Player'/)).toEqual([
    'pages/PlayerPage.tsx',
    'player/AudienceFollower.tsx',
  ]);
});
