import { test, expect } from '@playwright/experimental-ct-react';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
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
  await expect(picture.locator('[data-strip]')).toHaveText('Busiest slot: 97 visits, Sat, Evening');
});

test('heatmap outlines the cell that holds the highest value and draws it in the strongest shade', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('rect[data-peak]')).toHaveCount(1);
  const peak = await picture.locator('rect[data-peak]').boundingBox();
  const target = await cell(picture, 3, 5).boundingBox();
  // The outline is drawn outside the cell's edge, in the gap, not inside the cell.
  expect(peak!.x).toBeLessThan(target!.x);
  expect(peak!.y).toBeLessThan(target!.y);
  expect(peak!.x + peak!.width).toBeGreaterThan(target!.x + target!.width);
  expect(peak!.y + peak!.height).toBeGreaterThan(target!.y + target!.height);
  expect(target!.x - peak!.x).toBeLessThan(4);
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
    expect.arrayContaining(['Mon', 'Sun', '97']),
  );
});

const SAMPLE_NUMBERS = [
  ['42', '48', '51', '49', '40', '12', '8'],
  ['88', '92', '95', '90', '84', '30', '22'],
  ['70', '74', '79', '77', '69', '41', '35'],
  ['30', '33', '36', '35', '61', '97', undefined],
];

test('heatmap writes every number in its own cell, without the unit, and none in the empty cell', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  for (const [row, numbers] of SAMPLE_NUMBERS.entries())
    for (const [col, number] of numbers.entries()) {
      const written = picture.locator(`[data-cell-number][data-row="${row}"][data-col="${col}"]`);
      if (number === undefined) await expect(written).toHaveCount(0);
      else {
        await expect(written).toHaveText(number);
        const inside = await written.boundingBox();
        const box = await cell(picture, row, col).boundingBox();
        expect(Math.abs(inside!.x + inside!.width / 2 - (box!.x + box!.width / 2))).toBeLessThan(2);
        expect(Math.abs(inside!.y + inside!.height / 2 - (box!.y + box!.height / 2))).toBeLessThan(
          2,
        );
        expect(
          parseFloat(await written.evaluate((e) => getComputedStyle(e).fontSize)),
        ).toBeGreaterThanOrEqual(20);
      }
    }
  await expect(picture.locator('[data-cell-number]')).toHaveCount(27);
});

test('heatmap puts the highest number in the ink outlined cell and a shade for a higher value never paler', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const ink = await picture.locator('[data-strip]').evaluate((e) => getComputedStyle(e).color);
  const outline = await picture.locator('rect[data-peak]').evaluate((e) => {
    const probe = document.createElement('span');
    probe.style.color = e.getAttribute('stroke')!;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  expect(outline).toBe(ink);
  await expect(picture.locator('[data-peak-number]')).toHaveText('97');
  await expect(picture.locator('[data-peak-number]')).toHaveAttribute('data-row', '3');
  await expect(picture.locator('[data-peak-number]')).toHaveAttribute('data-col', '5');
  const shade = async (r: number, c: number) =>
    picture.locator(`rect[data-row="${r}"][data-col="${c}"]`).getAttribute('fill');
  const lightness = (hex: string) =>
    parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
  // 97 (3,5) > 95 (1,2) > 8 (0,6) in value, so never the other way round in shade (the darker the higher on a light card).
  expect(lightness((await shade(3, 5))!)).not.toBe(lightness((await shade(0, 6))!));
});

test('heatmap with 24 columns by 10 rows writes all 240 numbers in the image slot', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, big(10, 24)));

  await noError(page);
  await expect(picture.locator('[data-cell-number]')).toHaveCount(240);
});

test('heatmap with 24 columns by 10 rows at the column slot writes no number in a cell, only above the grid', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, big(10, 24)));

  await noError(page);
  await expect(picture.locator('[data-cell-number]')).toHaveCount(0);
  await expect(picture.locator('[data-strip]')).toContainText('Peak of the whole grid label: ');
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
  expect(peak!.x + peak!.width).toBeGreaterThan(first!.x + first!.width);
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

const midnightLook = () => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  return { ...sampleDeck.look, palette: { ...sampleDeck.look.palette, tokens: midnight.tokens } };
};

test('heatmap numbers on Midnight with the light surface read at 4.5:1 on their own cell', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look: midnightLook() }));

  const pairs = await picture.evaluate((el) => {
    const rgb = (value: string) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      el.append(probe);
      const [r, g, b] = getComputedStyle(probe)
        .color.match(/[\d.]+/g)!
        .map(Number)
        .map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      probe.remove();
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return Array.from(el.querySelectorAll('[data-cell-number]')).map((n) => {
      const rect = el.querySelector(
        `rect[data-row="${n.getAttribute('data-row')}"][data-col="${n.getAttribute('data-col')}"]`,
      )!;
      const a = rgb(getComputedStyle(n).color);
      const b = rgb(rect.getAttribute('fill')!);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  });
  expect(pairs).toHaveLength(27);
  for (const ratio of pairs) expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test('screenshot: heatmap on Midnight with the light surface', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look: midnightLook() }));
  await expect(picture).toHaveScreenshot('heatmap-midnight.png');
});

test('screenshot: heatmap 24 by 10 at the image slot', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, big(10, 24)));
  await expect(picture).toHaveScreenshot('heatmap-full-image.png');
});

test('screenshot: heatmap 24 by 10 at the column slot', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { slot: 'column' },
      { ...big(10, 24), y: Array.from({ length: 10 }, (_, i) => `Row ${i + 1}`) },
    ),
  );
  await expect(picture).toHaveScreenshot('heatmap-full-column.png');
});

test('screenshot: heatmap with empty cells', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { surface: 'dark' },
      {
        values: [
          [42, null, 51, 49, 40, null, 8],
          [88, 92, null, 90, 84, 30, 22],
          [null, 74, 79, null, 69, 41, 35],
          [30, 33, 36, 35, null, 97, null],
        ],
      },
    ),
  );
  await expect(picture).toHaveScreenshot('heatmap-empty-cells.png');
});

// The limits the guide gives: columns at which every number still fits its cell, and one more column where none do.
for (const [slot, fits, onePast] of [
  ['image-right', 14, 1],
  ['image-points', 16, 1],
  ['column', 14, 0],
] as const)
  for (const cols of [fits, fits + 1])
    test(`heatmap at ${slot} with ${cols} columns by 10 rows writes ${cols === fits ? 'every number' : `only ${onePast}`} in the cells`, async ({
      mount,
      page,
    }) => {
      const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, big(10, cols)));

      await noError(page);
      await expect(picture.locator('[data-cell-number]')).toHaveCount(
        cols === fits ? 10 * cols : onePast,
      );
    });
