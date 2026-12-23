// @vitest-environment node
// The preview script try_page hands to an agent (SW-1600 C3), run by Node as the agent runs it, with a stand-in for
// Playwright: what it writes into index.html from slide text must stay text.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';

const SCRIPT = resolve(process.cwd(), '../SlideWorks.WebApi/Features/Render/Draft/preview.mjs');
const HOSTILE = '</script><img onerror=x>';

// Slide 1 is drawn and slide 2 refused; both carry the hostile text.
const stub = `
const slide = (attributes) => ({
  getAttribute: async (name) => attributes[name] ?? null,
  screenshot: async () => {},
});
const slides = [
  slide({ 'data-slide': '1', 'data-checks': '[]' }),
  slide({ 'data-slide': '2', 'data-layout': 'quote', 'data-error': ${JSON.stringify(HOSTILE)} }),
];
const page = {
  goto: async () => {},
  setInputFiles: async () => {},
  waitForSelector: async () => {},
  getAttribute: async () => null,
  locator: () => ({ all: async () => slides }),
};
export const chromium = { launch: async () => ({ newPage: async () => page, close: async () => {} }) };
`;

let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('index.html escapes script and img markup from notes, headlines and refusals', async () => {
  dir = mkdtempSync(join(tmpdir(), 'preview-'));
  const playwright = join(dir, 'node_modules', 'playwright');
  mkdirSync(playwright, { recursive: true });
  writeFileSync(
    join(playwright, 'package.json'),
    JSON.stringify({ name: 'playwright', type: 'module', exports: './index.js' }),
  );
  writeFileSync(join(playwright, 'index.js'), stub);
  const preview = { url: 'http://localhost/render/draft', page: 'New page', template: 'Talk' };
  writeFileSync(
    join(dir, 'preview.mjs'),
    readFileSync(SCRIPT, 'utf8').replace('__PREVIEW__', () => JSON.stringify(preview)),
  );
  const slide = { layout: 'quote', slots: { headline: HOSTILE }, notes: HOSTILE };
  writeFileSync(join(dir, 'slides.json'), JSON.stringify({ title: 'T', slides: [slide, slide] }));

  await promisify(execFile)(process.execPath, [join(dir, 'preview.mjs')]);

  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  expect(html).not.toContain('</script>');
  expect(html).not.toContain('<img onerror');
  // Notes of the drawn slide, then the headline and the error of the refused one.
  expect(html.split('&#60;/script&#62;&#60;img onerror=x&#62;')).toHaveLength(4);
});
