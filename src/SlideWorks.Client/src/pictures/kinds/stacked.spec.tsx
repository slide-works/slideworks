import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { boxesOf, drawFile, fileFor, noError, overlap } from './changeSpec';

const app = <AppRoutes />;
const KIND = 'stacked';

test('stacked picture writes the totals over the first and last column and the names beside the last', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  // 8 + 96 + 78 = 182 and 371 + 21 + 16 = 408, as on the gallery sheet.
  for (const text of ['182', '408', 'New pipeline', 'Old pipeline', 'By hand', 'Jan', 'Dec'])
    expect(texts).toContain(text);
  const middle = texts.filter((t) => t === '300');
  expect(middle.length).toBeLessThanOrEqual(1);
});

test('stacked picture sits the highlighted series on the baseline in the accent', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        series: [
          { name: 'Alpha', values: [10, 10, 10] },
          { name: 'Bravo', values: [20, 25, 30], highlight: true },
        ],
        x: ['a', 'b', 'c'],
      },
    ),
  );

  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-testid="picture"]')!)
      .getPropertyValue('--sw-accent')
      .trim()
      .toLowerCase(),
  );
  const bars = await picture
    .locator('svg path[fill]')
    .evaluateAll((paths) =>
      paths
        .map((p) => ({
          fill: p.getAttribute('fill')?.toLowerCase(),
          box: p.getBoundingClientRect(),
        }))
        .filter((p) => p.box.width > 20 && p.box.height > 20),
    );
  const accentBars = bars.filter((b) => b.fill === accent);
  expect(accentBars).toHaveLength(3);
  const others = bars.filter((b) => b.fill !== accent);
  // On the baseline: every accent bar's bottom is at or below every other bar's bottom.
  const floor = Math.max(...others.map((b) => b.box.bottom));
  for (const bar of accentBars) expect(bar.box.bottom).toBeGreaterThanOrEqual(floor - 3);
});

test('stacked picture writes totals without floating point noise', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        x: ['a', 'b'],
        series: [
          { name: 'Alpha', values: [0.1, 0.7] },
          { name: 'Bravo', values: [0.2, 0.1] },
        ],
        unit: '%',
      },
    ),
  );

  const texts = (await boxesOf(picture)).map((b) => b.text);
  expect(texts).toContain('0.3%');
  expect(texts).toContain('0.8%');
  expect(texts.some((t) => t.includes('0000'))).toBe(false);
});

for (const [name, series] of [
  [
    'equal',
    [
      [5, 5, 5],
      [5, 5, 5],
    ],
  ],
  [
    'zero',
    [
      [0, 0, 0],
      [0, 0, 0],
    ],
  ],
  [
    'one huge',
    [
      [1, 2, 3],
      [4, 5, 9_000_000],
    ],
  ],
] as const) {
  test(`stacked picture draws values that are ${name}`, async ({ mount, page }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(
        KIND,
        {},
        {
          x: ['a', 'b', 'c'],
          series: series.map((values, i) => ({ name: `Part ${i + 1}`, values })),
          unit: undefined,
        },
      ),
    );
    await noError(page);
    const boxes = await boxesOf(picture);
    expect(boxes.map((b) => b.text)).toContain('Part 1');
    expect(boxes.map((b) => b.text)).toContain('Part 2');
  });
}

test('stacked picture keeps the names apart when the last column is thin', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        x: ['a', 'b'],
        series: [
          { name: 'Northwind coastal frei', values: [10, 0.5] },
          { name: 'Harbour inland rail', values: [10, 0.5] },
          { name: 'Sam Rivera team', values: [10, 0.5], highlight: true },
          { name: 'Lighthouse air cargo', values: [10, 0.5] },
        ],
      },
    ),
  );

  await noError(page);
  const names = (await boxesOf(picture)).filter((b) =>
    [
      'Northwind coastal frei',
      'Harbour inland rail',
      'Sam Rivera team',
      'Lighthouse air cargo',
    ].includes(b.text),
  );
  expect(names).toHaveLength(4);
  for (const [i, a] of names.entries())
    for (const b of names.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
});

test('stacked picture gives its data in words that are not drawn', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('figcaption')).toContainText('New pipeline is the part to read');
  await expect(picture.locator('figcaption')).toContainText('Total at Dec: 408');
});

test('screenshot: stacked picture on a light slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await expect(picture).toHaveScreenshot('stacked-light.png');
});

test('screenshot: stacked picture on a dark slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await expect(picture).toHaveScreenshot('stacked-dark.png');
});

test('screenshot: stacked picture on Midnight with the light surface', async ({ mount, page }) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('stacked-midnight.png');
});

const fullest = {
  x: Array.from({ length: 12 }, (_, i) => `Month ${i + 1}`),
  series: [
    {
      name: 'Northwind coastal frei',
      values: Array.from({ length: 12 }, (_, i) => 120 + i * 11.5),
    },
    { name: 'Harbour inland rail', values: Array.from({ length: 12 }, (_, i) => 80 + i * 4.25) },
    {
      name: 'Sam Rivera team',
      values: Array.from({ length: 12 }, (_, i) => 20 + i * 15),
      highlight: true,
    },
    { name: 'Lighthouse air cargo', values: Array.from({ length: 12 }, (_, i) => 60 - i * 2) },
  ],
  unit: 'k',
};

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: stacked picture with the fullest data in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, fullest));
    const error = await page.getByTestId('picture-page').getAttribute('data-error');
    if (error !== null) expect(error).toContain("doesn't fit");
    await expect(picture).toHaveScreenshot(`stacked-fullest-${slot}.png`);
  });
}
