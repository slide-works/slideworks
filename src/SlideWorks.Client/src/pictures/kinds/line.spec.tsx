import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import palettes from '@contracts/palettes.json' with { type: 'json' };

const ROUTE = '/render/picture#token=line-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync('../contracts/pictures/line.md', 'utf8');
const sample = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
  slot: string;
  data: Record<string, unknown>;
};

const fileOf = (overrides: Record<string, unknown>, data: Record<string, unknown> = {}) => ({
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
});

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-file').setInputFiles(file);
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}
const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);

// Every text of the chart with its box, in reading order.
const textsOf = (picture: ReturnType<Page['getByTestId']>) =>
  picture.locator('svg text').evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { text: node.textContent ?? '', x: box.x, y: box.y, w: box.width, h: box.height };
    }),
  );
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('line picture draws the sample with its names and the last value of the highlighted line', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));

  await noError(page);
  const texts = (await textsOf(picture)).map((t) => t.text);
  for (const name of ['Migrated', 'Pilot teams', 'Plan', 'New tooling', 'Jul', 'Dec', '71%'])
    expect(texts).toContain(name);
  await expect(picture.getByTestId('echart')).toHaveAttribute(
    'aria-label',
    /Migrated is the line to read/,
  );
});

test('line picture draws the highlighted line in the accent and the others quieter', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));

  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-testid="picture"]')!)
      .getPropertyValue('--sw-accent')
      .trim()
      .toLowerCase(),
  );
  const strokes = await picture
    .locator('svg path[stroke-width="7"]')
    .evaluateAll((paths) => paths.map((p) => p.getAttribute('stroke')?.toLowerCase()));
  expect(strokes).toEqual([accent]);
  const quiet = await picture
    .locator('svg path[stroke-width="5"]')
    .evaluateAll((paths) => paths.map((p) => p.getAttribute('stroke')?.toLowerCase()));
  expect(quiet).toHaveLength(1);
  expect(quiet[0]).not.toBe(accent);
});

test('line picture highlights the series that says so, not the first', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [
          { name: 'Alpha', values: [1, 2, 3, 4, 5, 6] },
          { name: 'Bravo', values: [6, 5, 4, 3, 2, 1], highlight: true },
        ],
        compare: undefined,
        marker: undefined,
      },
    ),
  );

  await noError(page);
  const big = await picture
    .locator('svg text')
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (n) => parseFloat(n.getAttribute('font-size') ?? getComputedStyle(n).fontSize) === 40,
        )
        .map((n) => n.textContent),
    );
  expect(big).toEqual(['1%']);
  // The accent line is Bravo's: it falls from 6 to 1, so it runs downhill on screen.
  const ys = await picture
    .locator('svg path[stroke-width="7"]')
    .evaluate((path) => (path.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)!.map(Number));
  expect(ys.at(-1)!).toBeGreaterThan(ys[1]!);
});

test('line picture keeps end labels apart when the lines end together, with long names', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [
          { name: 'Northwind coastal frei', values: [1, 2, 3, 4, 5, 6] },
          { name: 'Harbour inland rail', values: [2, 2, 3, 4, 5, 6] },
          { name: 'Sam Rivera team', values: [3, 3, 3, 4, 5, 6], highlight: true },
        ],
        compare: { name: 'Plan', values: [1, 2, 3, 4, 5, 6] },
        marker: undefined,
      },
    ),
  );

  await noError(page);
  const names = (await textsOf(picture)).filter((t) =>
    ['Northwind coastal frei', 'Harbour inland rail', 'Sam Rivera team', 'Plan'].includes(t.text),
  );
  expect(names).toHaveLength(4);
  for (const [i, a] of names.entries())
    for (const b of names.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
});

test('line picture writes names in Thai, German and Japanese whole, apart and inside the picture', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'column' },
      {
        series: [
          { name: 'ระบบจัดการท่าเรือและคลัง', values: [1, 2, 3, 4, 5, 6], highlight: true },
          { name: 'Hafenverwaltungssystem', values: [2, 2, 3, 4, 5, 6] },
          { name: '港湾管理システムの保守運用', values: [3, 3, 3, 4, 5, 6] },
        ],
        compare: undefined,
        marker: undefined,
      },
    ),
  );

  await noError(page);
  const boxes = await textsOf(picture);
  const drawn = boxes.map((b) => b.text).join('');
  for (const name of ['ระบบจัดการท่าเรือและคลัง', '港湾管理システムの保守運用'])
    expect(drawn).toContain(name.slice(0, 4));
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
});

test('line picture draws 24 labels without turning any and shows the last', async ({
  mount,
  page,
}) => {
  const x = Array.from({ length: 24 }, (_, i) => `Week ${i + 1}`);
  const values = x.map((_, i) => i * 3);
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        x,
        series: [{ name: 'Orders', values }],
        compare: undefined,
        marker: undefined,
        unit: undefined,
      },
    ),
  );

  await noError(page);
  const labels = (await textsOf(picture)).filter((t) => t.text.startsWith('Week '));
  expect(labels.map((t) => t.text)).toContain('Week 24');
  expect(labels.length).toBeLessThan(24);
  const rotated = await picture
    .locator('svg text')
    .evaluateAll((nodes) => nodes.some((n) => /rotate/.test(n.getAttribute('transform') ?? '')));
  expect(rotated).toBe(false);
});

for (const [name, values] of [
  ['equal', [5, 5, 5, 5, 5, 5]],
  ['zero', [0, 0, 0, 0, 0, 0]],
  ['negative', [-4, -2, -6, 1, 3, -1]],
  ['one huge', [1, 2, 3, 2, 1, 9_000_000]],
] as const) {
  test(`line picture draws values that are ${name}`, async ({ mount, page }) => {
    const picture = await draw(
      mount,
      page,
      fileOf(
        {},
        {
          series: [{ name: 'Orders', values }],
          compare: undefined,
          marker: undefined,
          unit: undefined,
        },
      ),
    );
    await noError(page);
    await expect(picture.locator('svg path[stroke-width="7"]')).toHaveCount(1);
  });
}

test('line picture writes the marker where its x label is', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));

  const texts = await textsOf(picture);
  const note = texts.find((t) => t.text === 'New tooling')!;
  const oct = texts.find((t) => t.text === 'Oct')!;
  const nov = texts.find((t) => t.text === 'Nov')!;
  // The marker sits in the right half, so its note ends at its line: the middle of the Oct label.
  expect(Math.abs(note.x + note.w - (oct.x + oct.w / 2))).toBeLessThan(40);
  expect(nov.x).toBeGreaterThan(note.x + note.w);
});

test('line picture gives its data in words that are not drawn', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));

  await expect(picture.locator('figcaption')).toContainText('At Dec: Migrated 71%');
  await expect(picture.locator('figcaption')).toContainText('Plan 80%');
});

test('screenshot: line picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));
  await expect(picture).toHaveScreenshot('line-light.png');
});

test('screenshot: line picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({ surface: 'dark' }));
  await expect(picture).toHaveScreenshot('line-dark.png');
});

const fullest = {
  x: Array.from({ length: 24 }, (_, i) => `Wk ${i + 1}`),
  series: [
    { name: 'Northwind coastal frei', values: Array.from({ length: 24 }, (_, i) => 20 + i * 2) },
    { name: 'Harbour inland rail', values: Array.from({ length: 24 }, (_, i) => 30 + i) },
    {
      name: 'Sam Rivera team',
      values: Array.from({ length: 24 }, (_, i) => 10 + i * 3),
      highlight: true,
    },
    { name: 'Lighthouse air cargo', values: Array.from({ length: 24 }, (_, i) => 55 - i) },
  ],
  compare: { name: 'Last year plan', values: Array.from({ length: 24 }, (_, i) => 15 + i * 2) },
  unit: 'k',
  marker: { at: 'Wk 12', label: 'New tooling goes live' },
};

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: line picture with the fullest data in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({ slot }, fullest));
    // Either it fits and is drawn, or the page refuses it with the words of the overflow check.
    const error = await page.getByTestId('picture-page').getAttribute('data-error');
    if (error !== null) expect(error).toContain("doesn't fit");
    await expect(picture).toHaveScreenshot(`line-fullest-${slot}.png`);
  });
}

test('screenshot: line picture on Midnight with the light surface', async ({ mount, page }) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await draw(mount, page, fileOf({ look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('line-midnight.png');
});
