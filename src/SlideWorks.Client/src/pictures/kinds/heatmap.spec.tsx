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
    .evaluateAll((n) => n.map((e) => ({ t: e.textContent, y: e.getBoundingClientRect() })));
  expect(rows.map((r) => r.t)).toEqual(['Morning', 'Noon', 'Afternoon', 'Evening']);
  // Each name stands beside its own row: its middle is the middle of that row's cells.
  for (const [row, label] of rows.entries()) {
    const box = (await cell(picture, row, 0).boundingBox())!;
    expect(label.y.y + label.y.height / 2, `row ${row}`).toBeCloseTo(box.y + box.height / 2, -1);
    expect(label.y.y + label.y.height / 2).toBeGreaterThan(box.y);
    expect(label.y.y + label.y.height / 2).toBeLessThan(box.y + box.height);
  }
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
  // A shade is as far from the card as it is strong: every higher value is at least as far from the card, the highest the farthest.
  const cells = await picture.evaluate((el) => {
    const parse = (value: string) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      el.append(probe);
      const rgb = getComputedStyle(probe)
        .color.match(/[\d.]+/g)!
        .map(Number);
      probe.remove();
      return rgb;
    };
    const card = parse(getComputedStyle(el).getPropertyValue('--sw-card').trim());
    return Array.from(el.querySelectorAll('rect[data-value]')).map((e) => {
      const c = parse(e.getAttribute('fill')!);
      return {
        value: Number(e.getAttribute('data-value')),
        far: Math.abs(c[0]! - card[0]!) + Math.abs(c[1]! - card[1]!) + Math.abs(c[2]! - card[2]!),
      };
    });
  });
  const byValue = [...cells].sort((a, b) => a.value - b.value);
  byValue.forEach((c, i) => {
    if (i > 0) expect(c.far, `value ${c.value}`).toBeGreaterThanOrEqual(byValue[i - 1]!.far);
  });
  expect(byValue.at(-1)!.far).toBeGreaterThan(byValue[0]!.far + 100);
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
    `Rendering failed: The heatmap doesn't fit this slot: the word "${'W'.repeat(20)}" is wider than the room for row names. Use a shorter word or a wider slot.`,
  );
});

test('screenshot: heatmap light', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await noError(page);
  await expect(picture).toHaveScreenshot('heatmap-light.png');
});

test('screenshot: heatmap dark', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await noError(page);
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
  await noError(page);
  await expect(picture).toHaveScreenshot('heatmap-midnight.png');
});

test('screenshot: heatmap 24 by 10 at the image slot', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, big(10, 24)));
  await noError(page);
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
  await noError(page);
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

const rowNames = (list: string[]) => ({
  x: ['Mon', 'Tue', 'Wed', 'Thu'],
  y: list,
  values: list.map((_, r) => [8 + r, 1410 - r * 100, null, 42]),
  unit: 'ms',
});

test('heatmap writes 8 beside 1,410 as 8 and 1,410, the line above and the words with the same text and the unit', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, rowNames(['North', 'South', 'East'])),
  );

  await noError(page);
  const numbers = await picture
    .locator('[data-cell-number]')
    .evaluateAll((n) => n.map((e) => e.textContent));
  expect(numbers).toEqual(['8', '1,410', '42', '9', '1,310', '42', '10', '1,210', '42']);
  await expect(picture.locator('[data-strip]')).toHaveText('Busiest slot: 1,410 ms, Tue, North');
  expect(await picture.locator('figcaption').textContent()).toContain(
    'Highest: 1,410 ms at North, Tue',
  );
});

test('heatmap lets row names take two lines at word edges, each beside its own row', async ({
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
      rowNames(['MMMMMMMMM WWWWWWWWW', 'South', 'WWWWWWWWW MMMMMMMMM']),
    ),
  );

  await noError(page);
  const labels = await picture.locator('[data-ylabel]').evaluateAll((n) =>
    n.map((e) => ({
      lines: Array.from(e.children).map((l) => l.textContent),
      box: e.getBoundingClientRect(),
    })),
  );
  expect(labels.map((l) => l.lines)).toEqual([
    ['MMMMMMMMM', 'WWWWWWWWW'],
    ['South'],
    ['WWWWWWWWW', 'MMMMMMMMM'],
  ]);
  for (const [row, label] of labels.entries()) {
    const box = (await cell(picture, row, 0).boundingBox())!;
    expect(label.box.y + label.box.height / 2).toBeCloseTo(box.y + box.height / 2, -1);
    expect(label.box.x + label.box.width).toBeLessThanOrEqual(box.x);
  }
});

test('heatmap with ink #57606a on Cobalt uses every shade from 1.5:1 up to the accent and writes no number in a cell', async ({
  mount,
  page,
}) => {
  const cobalt = palettes.palettes.find((p) => p.name === 'cobalt')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: { ...cobalt.tokens, ink: '#57606a' } },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));

  await noError(page);
  await expect(picture.locator('[data-cell-number]')).toHaveCount(0);
  await expect(picture.locator('[data-strip]')).toHaveText('Busiest slot: 97 visits, Sat, Evening');
  const fills = await picture
    .locator('rect[data-value]')
    .evaluateAll((n) =>
      n.map((e) => [Number(e.getAttribute('data-value')), e.getAttribute('fill')]),
    );
  const fillOf = (v: number) => fills.find((f) => f[0] === v)![1];
  expect(fillOf(8)).not.toBe(fillOf(97));
  expect(String(fillOf(97)).toLowerCase()).toBe(cobalt.tokens.accent.toLowerCase());
});

test("heatmap on Midnight with the light surface draws the palette's own accent and shades 1.5:1 on the real card", async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look: midnightLook() }));

  await noError(page);
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const seen = await picture.evaluate((el) => {
    const lum = (value: string) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      el.append(probe);
      const rgb = getComputedStyle(probe)
        .color.match(/[\d.]+/g)!
        .map(Number)
        .map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      probe.remove();
      return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
    };
    const card = lum(getComputedStyle(el).getPropertyValue('--sw-card').trim());
    const ratios = Array.from(el.querySelectorAll('rect[data-value]')).map((e) => {
      const l = lum(e.getAttribute('fill')!);
      return (Math.max(l, card) + 0.05) / (Math.min(l, card) + 0.05);
    });
    return {
      ratios,
      peak: el.querySelector('rect[data-value="97"]')!.getAttribute('fill'),
    };
  });
  expect(seen.peak!.toLowerCase()).toBe(midnight.tokens.accent.toLowerCase());
  for (const ratio of seen.ratios) expect(ratio).toBeGreaterThanOrEqual(1.5);
});

test('heatmap puts the first x label of a narrow column at the outer edge of its own column', async ({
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
        ...big(10, 24),
        x: Array.from({ length: 24 }, (_, i) =>
          i === 0 ? 'Wednesday' : i === 23 ? 'Thursday' : `C${i}`,
        ),
      },
    ),
  );

  await noError(page);
  const first = (await picture.locator('[data-xlabel="0"]').boundingBox())!;
  const col0 = (await cell(picture, 0, 0).boundingBox())!;
  expect(first.x).toBeCloseTo(col0.x - 1.5, -1);
  const last = (await picture.locator('[data-xlabel="23"]').boundingBox())!;
  const col23 = (await cell(picture, 0, 23).boundingBox())!;
  expect(last.x + last.width).toBeCloseTo(col23.x + col23.width + 1.5, -1);
});

test('heatmap refuses a row of 0 values in the contract words', async ({ mount, page }) => {
  await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      { values: [[], [1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7]] },
    ),
  );

  expect(await refusal(page)).toContain('data.values[0]: 0 values, but there are 7 x labels');
});

test('screenshot: heatmap with ink #57606a on Cobalt', async ({ mount, page }) => {
  const cobalt = palettes.palettes.find((p) => p.name === 'cobalt')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: { ...cobalt.tokens, ink: '#57606a' } },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('heatmap-grey-ink.png');
});

test('screenshot: heatmap with values from 8 to 1,410', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, rowNames(['North', 'South', 'East'])),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('heatmap-8-to-1410.png');
});

test('screenshot: heatmap with 24 by 9 in column and two-line row names', async ({
  mount,
  page,
}) => {
  const data = {
    ...big(9, 24),
    peak: 'Top',
    y: Array.from({ length: 9 }, (_, i) => `MMMMMMMMM WWWWWWWW${i}`),
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, data));
  await noError(page);
  await expect(picture).toHaveScreenshot('heatmap-column-two-line-rows.png');
});

// The sizes of the numbers in the cells and of the labels (SW-1659).
const sizesOf = (picture: Awaited<ReturnType<typeof drawFile>>) =>
  picture.evaluate((el) => {
    const size = (q: string) =>
      Math.max(
        ...Array.from(el.querySelectorAll(q)).map((e) => parseFloat(getComputedStyle(e).fontSize)),
      );
    return {
      number: el.querySelector('[data-cell-number]') ? size('[data-cell-number]') : 0,
      row: size('[data-ylabel]'),
      column: size('[data-xlabel]'),
      strip: size('[data-strip]'),
    };
  });

test('heatmap at the image slot writes its numbers at 30 and its labels and the line above at 26', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  expect(await sizesOf(picture)).toEqual({ number: 30, row: 26, column: 26, strip: 26 });
  await expect(picture.locator('[data-cell-number]')).toHaveCount(27);
});

test('heatmap at the limit where every cell still writes its number draws it at 22 and keeps every number', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-points' }, big(10, 16)),
  );

  await noError(page);
  const sizes = await sizesOf(picture);
  expect(sizes.number).toBeLessThanOrEqual(26);
  expect(sizes.number).toBeGreaterThanOrEqual(22);
  await expect(picture.locator('[data-cell-number]')).toHaveCount(160);
});
