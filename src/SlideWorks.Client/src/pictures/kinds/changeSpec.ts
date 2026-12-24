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

// What the picture page says about a drawing: the reason it was refused, or undefined when it is drawn.
export const refusal = (page: Page) => page.getByTestId('picture-page').getAttribute('data-error');

// One row of a before-after picture as it is on screen: each text with its box and colour, each dot with its centre.
export type RowOnScreen = {
  label: Box[];
  before: Box;
  after: Box;
  change: Box & { colour: string };
  verdict: string | null;
  dots: { before: number; after: number };
  y: number;
};
export const beforeAfterRows = (root: ReturnType<Page['getByTestId']>) =>
  root.evaluate((el) => {
    const box = (n: Element) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      return { text: n.textContent ?? '', x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const rows: RowOnScreen[] = [];
    for (const [i, bar] of Array.from(el.querySelectorAll('line[data-verdict]')).entries()) {
      const at = (kind: string) =>
        Number(el.querySelector(`circle[data-dot="${kind}"][data-row="${i}"]`)!.getAttribute('cx'));
      const change = el.querySelector(`[data-change="${i}"]`)!;
      rows.push({
        label: Array.from(el.querySelectorAll(`[data-label="${i}"] > span`)).map(box),
        before: box(el.querySelector(`[data-value="before"][data-row="${i}"]`)!),
        after: box(el.querySelector(`[data-value="after"][data-row="${i}"]`)!),
        change: { ...box(change), colour: getComputedStyle(change).color },
        verdict: bar.getAttribute('data-verdict'),
        dots: { before: at('before'), after: at('after') },
        y: Number(bar.getAttribute('y1')),
      });
    }
    return rows;
  });

// The size of the picture in a slot, from contracts/picture-sizes.json.
export const SLOT_SIZE = {
  image: { width: 1680, height: 580 },
  'image-points': { width: 936, height: 580 },
  'image-right': { width: 856, height: 840 },
  column: { width: 820, height: 620 },
} as const;

// One row of a slope picture as it is on screen, in picture pixels: the name lines and number at each end, where each
// leader ends, and the line between the columns.
export type SlopeSide = {
  name: Box[];
  number: Box;
  fontSize: number;
  centre: number;
  leader?: { from: number; to: number };
};
export type SlopeRowOnScreen = {
  from: SlopeSide;
  to: SlopeSide;
  line: { x1: number; y1: number; x2: number; y2: number; stroke: string; lead: boolean };
};
export const slopeRows = (root: ReturnType<Page['getByTestId']>) =>
  root.evaluate((el) => {
    const origin = el.getBoundingClientRect();
    const box = (n: Element) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      return {
        text: n.textContent ?? '',
        x: b.x - origin.x,
        y: b.y - origin.y,
        w: b.width,
        h: b.height,
      };
    };
    const rows: SlopeRowOnScreen[] = [];
    const count = el.querySelectorAll('g[data-slope]').length;
    for (let i = 0; i < count; i++) {
      const side = (which: 'from' | 'to'): SlopeSide => {
        const cell = el.querySelector(`[data-row="${i}"][data-side="${which}"]`)!;
        const number = cell.querySelector('[data-value]')!;
        const names = Array.from(cell.querySelectorAll('[data-name] > span'));
        const path = el.querySelector(`path[data-leader="${which}"][data-row="${i}"]`);
        const d = path
          ?.getAttribute('d')
          ?.match(/-?[\d.]+/g)
          ?.map(Number);
        const nb = box(number);
        return {
          name: names.map(box),
          number: nb,
          fontSize: parseFloat(getComputedStyle(number).fontSize),
          centre: nb.y + nb.h / 2,
          leader: d ? { from: d[1]!, to: d[3]! } : undefined,
        };
      };
      const g = el.querySelector(`g[data-slope="${i}"]`)!;
      const line = g.querySelector('line[data-line]')!;
      const at = (k: string) => Number(line.getAttribute(k));
      rows.push({
        from: side('from'),
        to: side('to'),
        line: {
          x1: at('x1'),
          y1: at('y1'),
          x2: at('x2'),
          y2: at('y2'),
          stroke: line.getAttribute('stroke')!,
          lead: g.getAttribute('data-lead') === 'true',
        },
      });
    }
    return rows;
  });
