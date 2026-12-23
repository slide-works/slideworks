import { expect, type test as ctTest } from '@playwright/experimental-ct-react';
import type { ReactElement } from 'react';
import type { Page } from 'playwright/test';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';

// Spec-only support for the specs of the kinds that show change: draws a kind's guide sample, or the sample changed, on
// the picture page and hands back what is on screen.
interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

// The page may wait up to its own font limit (10 s) before it settles, so a test waits a little longer than that.
const SETTLE_TIMEOUT_MS = 15_000;
const SESSION = '/api/render/draft%3Atalk%400/session';
type Mount = Parameters<Parameters<typeof ctTest>[2]>[0]['mount'];
export type Box = { text: string; x: number; y: number; w: number; h: number };

export function sampleOf(kindName: string) {
  const guide = fs.readFileSync(`../contracts/pictures/${kindName}.md`, 'utf8');
  return JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
    slot: string;
    data: Record<string, unknown>;
  };
}

export const fileFor = (
  kindName: string,
  overrides: Record<string, unknown> = {},
  data: Record<string, unknown> = {},
) => {
  const sample = sampleOf(kindName);
  return {
    name: 'picture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        ...sample,
        look: sampleDeck.look,
        ...overrides,
        data: { ...sample.data, ...data },
      }),
    ),
  };
};

// `app` is <AppRoutes /> as the spec imported it: only the spec's own imports can be mounted.
export async function drawFile(
  mount: Mount,
  page: Page,
  app: ReactElement,
  file: ReturnType<typeof fileFor>,
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(app, { hooksConfig: { route: '/render/picture#token=t&template=talk&version=0' } });
  await page.getByTestId('picture-file').setInputFiles(file);
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true', {
    timeout: SETTLE_TIMEOUT_MS,
  });
  return page.getByTestId('picture');
}

export const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);

// Every drawn text of an element with its box: SVG text and HTML text, not the sr-only words.
export const boxesOf = (root: ReturnType<Page['getByTestId']>) =>
  root.evaluate((el) => {
    const out: { text: string; x: number; y: number; w: number; h: number }[] = [];
    for (const node of el.querySelectorAll('svg text')) {
      const b = node.getBoundingClientRect();
      out.push({ text: node.textContent ?? '', x: b.x, y: b.y, w: b.width, h: b.height });
    }
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest('svg, figcaption') || !n.textContent?.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      out.push({ text: n.textContent.trim(), x: b.x, y: b.y, w: b.width, h: b.height });
    }
    return out;
  });

export const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
