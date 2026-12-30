// @vitest-environment node
import { expect, it } from 'vitest';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const srcDir = new URL('../', import.meta.url);

// A surface with no picture of its own, and why. A new surface gets a screenshot test instead of a line here.
const DRAWN_ELSEWHERE: Record<string, string> = {
  feedback: 'drawn in pages/deck and player, where it is mounted',
  'admin/directory': 'no picture when this test was added',
  'admin/speech': 'no picture when this test was added',
  'admin/translations/log/talk': 'no picture when this test was added',
  'countdown/player': 'no picture when this test was added',
  'openResponses/presenter': 'no picture when this test was added',
  'pages/deviceSignIn': 'no picture when this test was added',
  'pages/signIn': 'no picture when this test was added',
  'playbooks/editor/parts': 'no picture when this test was added',
  'playbooks/pages/list': 'no picture when this test was added',
  'playbooks/pages/picker': 'no picture when this test was added',
  'templates/review': 'no picture when this test was added',
  'templates/slideTypes': 'no picture when this test was added',
};

const files = fs
  .readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'));
const read = (file: string) => fs.readFileSync(new URL(file, srcDir), 'utf8');

const surfaces = files
  .filter((file) => file.endsWith('/testIds.ts'))
  .map((file) => file.slice(0, -'/testIds.ts'.length));
const drawn = files.filter(
  (file) => file.endsWith('.spec.tsx') && read(file).includes('toHaveScreenshot'),
);
const hasPicture = (surface: string) => drawn.some((file) => file.startsWith(`${surface}/`));

it('has a screenshot test for every folder with a testIds.ts', () => {
  const missing = surfaces.filter(
    (surface) => !(surface in DRAWN_ELSEWHERE) && !hasPicture(surface),
  );
  expect(surfaces).toContain('feedback');
  expect(missing).toEqual([]);
});

it('lists only surfaces with no picture of their own', () => {
  const stale = Object.keys(DRAWN_ELSEWHERE).filter(
    (surface) => !surfaces.includes(surface) || hasPicture(surface),
  );
  expect(stale).toEqual([]);
});
