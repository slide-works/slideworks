import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { boxesOf, drawFile, fileFor, noError, refusal } from './changeSpec';

const app = <AppRoutes />;
const KIND = 'heatmap';

const cell = (picture: Awaited<ReturnType<typeof drawFile>>, row: number, col: number) =>
  picture.locator(`rect[data-row="${row}"][data-col="${col}"]`);

const big = (rows: number, cols: number) => ({
  x: Array.from({ length: cols }, (_, i) => `Column ${i + 1}`),
  y: Array.from({ length: rows }, (_, i) => `Row name ${i + 1}`),
  values: Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (r * 7 + c * 3) % 50),
  ),
  peak: 'Peak of the whole grid label',
  unit: 'ms',
});

test('heatmap writes the highest number with its label, row and column above the grid', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  await expect(picture.locator('[data-strip]')).toHaveText('Busiest slot: 97 visits, Evening Sat');
});

test('heatmap outlines the cell that holds the highest value and draws it in the strongest shade', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('rect[data-peak]')).toHaveCount(1);
  const peak = await picture.locator('rect[data-peak]').boundingBox();
  const target = await cell(picture, 3, 5).boundingBox();
  expect(Math.abs(peak!.x - target!.x)).toBeLessThan(4);
  expect(Math.abs(peak!.y - target!.y)).toBeLessThan(4);
  const fills = async (r: number, c: number) => cell(picture, r, c).getAttribute('fill');
  expect(await fills(3, 5)).not.toBe(await fills(0, 6));
  await expect(cell(picture, 3, 6)).toHaveAttribute('fill', 'none');
  await expect(cell(picture, 3, 6)).toHaveAttribute('data-empty', 'true');
});

test('heatmap puts each row label at its row and each column label under its column', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const rows = await picture
    .locator('[data-ylabel]')
    .evaluateAll((n) => n.map((e) => ({ t: e.textContent, y: e.getBoundingClientRect().y })));
  expect(rows.map((r) => r.t)).toEqual(['Morning', 'Noon', 'Afternoon', 'Evening']);
  expect(rows.map((r) => r.y)).toEqual([...rows.map((r) => r.y)].sort((a, b) => a - b));
  const sat = await picture.locator('[data-xlabel="5"]').boundingBox();
  const col = await cell(picture, 0, 5).boundingBox();
  expect(sat!.x + sat!.width / 2).toBeCloseTo(col!.x + col!.width / 2, 0);
  expect((await boxesOf(picture)).map((b) => b.text)).toEqual(
    expect.arrayContaining(['Mon', 'Sun', '97 visits']),
  );
});

test('heatmap says every row, column, value and empty cell in words', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const words = await picture.locator('figcaption').textContent();
  expect(words).toContain('Highest: 97 visits at Evening, Sat (Busiest slot).');
  expect(words).toContain(
    'Evening: Mon 30 visits, Tue 33 visits, Wed 36 visits, Thu 35 visits, Fri 61 visits, Sat 97 visits, Sun empty.',
  );
  await expect(picture.locator('figure')).toHaveAttribute(
    'aria-label',
    'Heatmap, 4 rows by 7 columns',
  );
});

test('heatmap with several highest cells marks the first and says how many share it', async ({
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
        y: ['r1', 'r2'],
        values: [
          [1, 5],
          [5, 2],
        ],
      },
    ),
  );

  const peak = await picture.locator('rect[data-peak]').boundingBox();
  const first = await cell(picture, 0, 1).boundingBox();
  expect(Math.abs(peak!.x - first!.x)).toBeLessThan(4);
  expect(await picture.locator('figcaption').textContent()).toContain('shared by 2 cells');
});

test('heatmap with all values equal draws every cell in one shade; all empty says so', async ({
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
        y: ['r1', 'r2'],
        values: [
          [4, 4],
          [4, 4],
        ],
      },
    ),
  );

  const fills = await picture
    .locator('rect[data-value]')
    .evaluateAll((n) => n.map((e) => e.getAttribute('fill')));
  expect(new Set(fills).size).toBe(1);
});

test('heatmap with every cell empty draws outlines and says no values', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        x: ['a', 'b'],
        y: ['r1', 'r2'],
        values: [
          [null, null],
          [null, null],
        ],
      },
    ),
  );

  await expect(picture.locator('[data-strip]')).toHaveText('No values');
  await expect(picture.locator('rect[data-empty]')).toHaveCount(4);
});

test('heatmap with 24 columns by 10 rows at the column slot shows the first and last x labels, none rotated, and refuses nothing', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, big(10, 24)));

  await noError(page);
  const shown = await picture
    .locator('[data-xlabel]')
    .evaluateAll((n) => n.map((e) => e.getAttribute('data-xlabel')));
  expect(shown[0]).toBe('0');
  expect(shown.at(-1)).toBe('23');
  expect(shown.length).toBeLessThan(24);
  expect(
    await picture
      .locator('[data-xlabel]')
      .first()
      .evaluate((e) => getComputedStyle(e).transform),
  ).not.toContain('matrix(0');
});

test('heatmap refuses a row label too wide for the slot in words', async ({ mount, page }) => {
  await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { ...big(2, 2), y: ['W'.repeat(20), 'M'.repeat(20)] }),
  );

  expect(await refusal(page)).toBe(
    "Rendering failed: The heatmap doesn't fit this slot: shorten the row names or the peak label, use fewer rows or columns, or put it in a wider slot.",
  );
});

test('screenshot: heatmap light', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await expect(picture).toHaveScreenshot('heatmap-light.png');
});

test('screenshot: heatmap dark', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await expect(picture).toHaveScreenshot('heatmap-dark.png');
});
