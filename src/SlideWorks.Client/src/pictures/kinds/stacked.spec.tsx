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
  const bars = await picture.locator('svg path[fill]').evaluateAll((paths) =>
    paths
      .map((p) => ({
        fill: p.getAttribute('fill')?.toLowerCase(),
        box: p.getBoundingClientRect(),
      }))
      .filter((p) => p.box.width > 20 && p.box.height > 20),
  );
  const accentBars = bars.filter((b) => b.fill === accent);
  expect(accentBars).toHaveLength(3);
  // The accent bars are Bravo's (20, 25, 30), so they grow from the first column to the last.
  const grown = [...accentBars].sort((a, b) => a.box.x - b.box.x);
  expect(grown[2]!.box.height).toBeGreaterThan(grown[0]!.box.height + 10);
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

  const words = picture.locator('figcaption');
  await expect(words).toContainText('New pipeline: Jan 8, Feb 14, Mar 30');
  await expect(words).toContainText('Old pipeline: Jan 96, Feb 99');
  await expect(words).toContainText('By hand: Jan 78');
  await expect(words).toContainText('Highlighted: New pipeline.');
  await expect(words).toContainText('Total: Jan 182, Dec 408.');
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
  // The fullest data draws in both tight slots: every text inside the picture, none over another, and each total over its
  // own column and not wider than the column's room.
  test(`stacked picture draws the fullest data in the ${slot} slot, each total over its own column`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, fullest));
    await noError(page);
    const frame = (await picture.boundingBox())!;
    const boxes = await boxesOf(picture);
    for (const b of boxes) {
      expect(b.x, b.text).toBeGreaterThanOrEqual(frame.x);
      expect(b.x + b.w, b.text).toBeLessThanOrEqual(frame.x + frame.width);
    }
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
    const total = (text: string) => boxes.find((b) => b.text === text)!;
    const first = total('280 k');
    const final = total('596.3 k');
    const month = (text: string) => boxes.find((b) => b.text === text)!;
    expect(
      Math.abs(first.x + first.w / 2 - (month('Month 1').x + month('Month 1').w / 2)),
    ).toBeLessThan(40);
    expect(
      Math.abs(final.x + final.w / 2 - (month('Month 12').x + month('Month 12').w / 2)),
    ).toBeLessThan(40);
    // Not over the second column: the first total ends before the second bar starts.
    const bars = await picture.locator('svg path[fill]').evaluateAll((paths) =>
      paths
        .map((p) => p.getBoundingClientRect())
        .filter((r) => r.width > 6 && r.width < 40 && r.height > 4)
        .map((r) => ({ x: r.x, w: r.width })),
    );
    // Segments of one column differ by their border: columns are the x values more than 6 px apart.
    const columns = bars
      .map((b) => b.x)
      .sort((a, b) => a - b)
      .filter((x, i, all) => i === 0 || x - all[i - 1]! > 6);
    const secondBarX = columns[1]!;
    expect(first.x + first.w).toBeLessThanOrEqual(secondBarX);
  });
}

test('stacked picture writes each name beside its own segment, the highlighted lowest', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  const boxes = await boxesOf(picture);
  const y = (text: string) => boxes.find((b) => b.text === text)!.y;
  expect(y('New pipeline')).toBeGreaterThan(y('Old pipeline'));
  expect(y('Old pipeline')).toBeGreaterThan(y('By hand'));
});

test('stacked picture writes each total over its own column', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  const boxes = await boxesOf(picture);
  const centre = (text: string) => {
    const b = boxes.find((t) => t.text === text)!;
    return b.x + b.w / 2;
  };
  expect(Math.abs(centre('182') - centre('Jan'))).toBeLessThan(20);
  expect(Math.abs(centre('408') - centre('Dec'))).toBeLessThan(20);
});

test('stacked picture draws names with braces as they are written and at full strength', async ({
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
          { name: 'Set {a}', values: [5, 9.5], highlight: true },
          { name: 'Set {c}', values: [3, 4] },
        ],
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  expect(texts).toContain('Set {a}');
  expect(texts).toContain('Set {c}');
  const faint = await picture
    .locator('svg text')
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (n) =>
            Number(getComputedStyle(n).opacity) < 1 || Number(n.getAttribute('opacity') ?? 1) < 1,
        )
        .map((n) => n.textContent),
    );
  expect(faint).toEqual([]);
});

test('stacked picture keeps the lowest name above the x labels when the highlighted series ends at zero', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { slot: 'column' },
      {
        x: ['September 01', 'September 02', 'September 03', 'September 04'],
        series: [
          { name: 'NORTHWIND COASTAL FREIGH', values: [3, 2, 1, 0], highlight: true },
          { name: 'Other', values: [4, 5, 6, 7] },
        ],
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const boxes = await boxesOf(picture);
  const axis = Math.min(...boxes.filter((b) => b.text.startsWith('September')).map((b) => b.y));
  for (const b of boxes.filter((t) => /NORTHWIND|COASTAL|FREIGH/.test(t.text)))
    expect(b.y + b.h, b.text).toBeLessThanOrEqual(axis);
});

test('stacked picture writes a total of 1.2 million on an axis in millions', async ({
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
          { name: 'One', values: [400_000, 800_000], highlight: true },
          { name: 'Two', values: [300_000, 400_000] },
        ],
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  expect(texts).toContain('1.2M');
  expect(texts.some((t) => /K$/.test(t))).toBe(false);
});

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: stacked picture with the fullest data in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, fullest));
    await expect(picture).toHaveScreenshot(`stacked-fullest-${slot}.png`);
  });
}

test('screenshot: stacked picture with totals around 1.2 million', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        x: ['2024', '2025'],
        series: [
          { name: 'Subscriptions', values: [400_000, 800_000], highlight: true },
          { name: 'Services', values: [300_000, 400_000] },
        ],
        unit: '$',
      },
    ),
  );
  await expect(picture).toHaveScreenshot('stacked-million.png');
});
