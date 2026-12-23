import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { boxesOf, drawFile, fileFor, noError, overlap } from './changeSpec';

const app = <AppRoutes />;
const KIND = 'slope';

const noneOverlap = (boxes: Awaited<ReturnType<typeof boxesOf>>) => {
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
};

test('slope picture writes every name and number at both ends and the two moments', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  for (const text of ['January', 'December', 'Builds', 'Docs', '38', '81', '45', '58', '71', '66'])
    expect(texts).toContain(text);
  expect(texts.filter((t) => t === 'Builds')).toHaveLength(2);
});

test('slope picture puts the left label of each row beside the left end and the right beside the right', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const sides = await picture
    .locator('[data-side]')
    .evaluateAll((nodes) =>
      nodes.map((n) => ({ side: n.getAttribute('data-side'), x: n.getBoundingClientRect().x })),
    );
  const lefts = sides.filter((s) => s.side === 'from').map((s) => s.x);
  const rights = sides.filter((s) => s.side === 'to').map((s) => s.x);
  expect(Math.max(...lefts)).toBeLessThan(Math.min(...rights));
});

test('slope picture draws the highlighted line in the accent, last, and the others quieter', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-testid="picture"]')!)
      .getPropertyValue('--sw-accent')
      .trim()
      .toLowerCase(),
  );
  const groups = await picture.locator('g[data-slope]').evaluateAll((nodes) =>
    nodes.map((n) => ({
      lead: n.getAttribute('data-lead'),
      stroke: n.querySelector('line')!.getAttribute('stroke')!.toLowerCase(),
    })),
  );
  expect(groups.at(-1)).toEqual({ lead: 'true', stroke: accent });
  expect(groups.slice(0, -1).every((g) => g.lead === 'false' && g.stroke !== accent)).toBe(true);
});

test('slope picture keeps labels apart when values are close or equal, with long names', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Northwind coastal frei', from: 50, to: 50 },
    { label: 'Harbour inland rail', from: 50, to: 50.5 },
    { label: 'Sam Rivera team', from: 50.2, to: 50, highlight: true },
    { label: 'Lighthouse air cargo', from: 49.9, to: 50.1 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows }));

  await noError(page);
  noneOverlap(await boxesOf(picture));
});

for (const [name, values] of [
  ['equal', [5, 5]],
  ['zero', [0, 0]],
  ['negative', [-4, -9]],
  ['one huge', [1, 9_000_000]],
] as const) {
  test(`slope picture draws values that are ${name}`, async ({ mount, page }) => {
    const rows = [
      { label: 'Northwind', from: values[0], to: values[1] },
      { label: 'Harbour', from: values[0], to: values[0] },
    ];
    const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, unit: undefined }));
    await noError(page);
    noneOverlap(await boxesOf(picture));
  });
}

test('slope picture writes names in Thai and Japanese whole and apart', async ({ mount, page }) => {
  const rows = [
    { label: 'ระบบจัดการท่าเรือและคลัง', from: 3, to: 4, highlight: true },
    { label: '港湾管理システムの保守運用', from: 3.5, to: 3 },
    { label: 'Hafenverwaltungssystem', from: 4, to: 2 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { rows }));

  await noError(page);
  const boxes = await boxesOf(picture);
  expect(boxes.map((b) => b.text).join('')).toContain('港湾');
  noneOverlap(boxes);
});

test('slope picture gives its data in words that are not drawn', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('figcaption')).toContainText('Builds is the line to read.');
  await expect(picture.locator('figcaption')).toContainText(
    'Builds: 38 at January, 81 at December.',
  );
});

test('screenshot: slope picture on a light slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await expect(picture).toHaveScreenshot('slope-light.png');
});

test('screenshot: slope picture on a dark slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await expect(picture).toHaveScreenshot('slope-dark.png');
});

test('screenshot: slope picture on Midnight with the light surface', async ({ mount, page }) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('slope-midnight.png');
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
  ][i]!.slice(0, 24),
  from: 40 + i * 1.5,
  to: 41 + ((i * 7) % 5) * 0.5,
  highlight: i === 2,
}));

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: slope picture with eight close rows in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(KIND, { slot }, { rows: fullest, unit: '%' }),
    );
    const error = await page.getByTestId('picture-page').getAttribute('data-error');
    if (error !== null) expect(error).toContain("doesn't fit");
    await expect(picture).toHaveScreenshot(`slope-fullest-${slot}.png`);
  });
}
