import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { boxesOf, drawFile, fileFor, noError, overlap } from './changeSpec';

const app = <AppRoutes />;
const KIND = 'before-after';

test('before-after picture draws every label, value and signed change of the sample', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  for (const text of [
    'Search',
    'Checkout',
    'Before',
    'After',
    '42 min',
    '14 min',
    '−28 min',
    '+2 min',
    '0 min',
  ])
    expect(texts).toContain(text);
});

test('before-after picture puts each dot at its value on one shared scale', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const dots = await picture
    .locator('circle[data-dot]')
    .evaluateAll((nodes) =>
      nodes.map((n) => ({ kind: n.getAttribute('data-dot'), x: Number(n.getAttribute('cx')) })),
    );
  const before = dots.filter((d) => d.kind === 'before').map((d) => d.x);
  const after = dots.filter((d) => d.kind === 'after').map((d) => d.x);
  // Search 42 -> 14: before right of after; Inventory 27 -> 29: after right of before; Pricing 22 -> 22: together.
  expect(before[0]).toBeGreaterThan(after[0]!);
  expect(before[3]).toBeLessThan(after[3]!);
  expect(before[4]).toBe(after[4]);
  // The highest value of all (42) is the right end and the lowest (11) the left end.
  expect(Math.max(...before, ...after)).toBe(before[0]);
  expect(Math.min(...before, ...after)).toBe(after[1]);
});

test('before-after picture colours the change good when better is down and the value fell', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const good = await picture
    .locator('[data-change="0"]')
    .evaluate((n) => getComputedStyle(n).color);
  const bad = await picture.locator('[data-change="3"]').evaluate((n) => getComputedStyle(n).color);
  const none = await picture
    .locator('[data-change="4"]')
    .evaluate((n) => getComputedStyle(n).color);
  expect(new Set([good, bad, none]).size).toBe(3);
  const verdicts = await picture
    .locator('line[data-verdict]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-verdict')));
  expect(verdicts).toEqual(['good', 'good', 'good', 'bad', 'none']);
});

test('before-after picture flips the colours when better is up', async ({ mount, page }) => {
  const up = await drawFile(mount, page, app, fileFor(KIND, {}, { better: 'up' }));
  const flipped = await up
    .locator('line[data-verdict]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-verdict')));
  expect(flipped).toEqual(['bad', 'bad', 'bad', 'good', 'none']);
});

test('before-after picture writes the lower value left of its dot and the higher right', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const search = await picture
    .locator('[data-value]')
    .evaluateAll((nodes) =>
      nodes
        .slice(0, 2)
        .map((n) => ({ which: n.getAttribute('data-value'), x: n.getBoundingClientRect().x })),
    );
  // Search fell from 42 to 14: "after" (14) is the lower, so its number is the left one.
  expect(search.find((s) => s.which === 'after')!.x).toBeLessThan(
    search.find((s) => s.which === 'before')!.x,
  );
});

test('before-after picture handles negative values, equal values and one huge value', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Northwind', before: -40, after: -10 },
    { label: 'Harbour', before: 3, after: 3 },
    { label: 'Sam Rivera', before: 1, after: 9_000_000 },
  ];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows, unit: undefined, better: 'up' }),
  );

  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  expect(texts).toContain('−40');
  expect(texts).toContain('+30');
  expect(texts).toContain('+9M');
  expect(texts).toContain('0');
});

test('before-after picture writes small changes without floating point noise', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Northwind', before: 0.1, after: 0.3 },
    { label: 'Harbour', before: 1.1, after: 0.4 },
  ];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows, unit: '%', better: 'up' }),
  );

  const texts = (await boxesOf(picture)).map((b) => b.text);
  expect(texts).toContain('+0.2%');
  expect(texts).toContain('−0.7%');
});

test('before-after picture wraps a long label, in Thai too, and never overlaps the numbers', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Northwind coastal freight handling', before: 10, after: 4 },
    { label: 'ระบบจัดการท่าเรือและคลังสินค้า', before: 8, after: 9 },
    { label: 'Hafenverwaltungssystemwartung', before: 5, after: 5 },
    { label: '港湾管理システムの保守と運用', before: 7, after: 2 },
  ].map((r) => ({ ...r, label: r.label.slice(0, 28) }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { rows }));

  const error = await page.getByTestId('picture-page').getAttribute('data-error');
  expect(error).toBeNull();
  const boxes = await boxesOf(picture);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
});

test('before-after picture gives its data in words that are not drawn', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('figcaption')).toContainText(
    'Search: 42 min Before, 14 min After, −28 min (better).',
  );
  await expect(picture.locator('figcaption')).toContainText(
    'Inventory: 27 min Before, 29 min After, +2 min (worse).',
  );
});

test('screenshot: before-after picture on a light slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await expect(picture).toHaveScreenshot('before-after-light.png');
});

test('screenshot: before-after picture on a dark slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await expect(picture).toHaveScreenshot('before-after-dark.png');
});

test('screenshot: before-after picture on Midnight with the light surface', async ({
  mount,
  page,
}) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('before-after-midnight.png');
});

const fullest = Array.from({ length: 8 }, (_, i) => ({
  label: [
    'Northwind coastal freight',
    'Harbour inland rail',
    'Sam Rivera team',
    'Lighthouse air cargo',
    'Quayside depot',
    'Marina ferry line',
    'Dockside storage',
    'Canal barge route',
  ][i]!,
  before: 120 + i * 17.5,
  after: 40 + i * 9.25,
}));

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: before-after picture with eight rows in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(KIND, { slot }, { rows: fullest, unit: 'min' }),
    );
    const error = await page.getByTestId('picture-page').getAttribute('data-error');
    if (error !== null) expect(error).toContain("doesn't fit");
    await expect(picture).toHaveScreenshot(`before-after-fullest-${slot}.png`);
  });
}
