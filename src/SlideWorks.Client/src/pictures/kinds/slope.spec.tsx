import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { contrastRatio } from '../../templates/editor/contrast';
import {
  SLOT_SIZE,
  boxesOf,
  drawFile,
  fileFor,
  noError,
  overlap,
  refusal,
  slopeRows,
} from './changeSpec';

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
    { label: 'Northwind coastal lane', from: 50, to: 50 },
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
  await noError(page);
  await expect(picture).toHaveScreenshot('slope-light.png');
});

test('screenshot: slope picture on a dark slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await noError(page);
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

const ordinary = [
  'Northwind coastal lines',
  'Harbour inland rail',
  'Sam Rivera team',
  'Lighthouse air cargo',
  'Quayside depot',
  'Marina ferry line',
  'Dockside storage',
  'Canal barge route',
].map((label) => label.slice(0, 24));

// Eight ordinary names, values that are close, so the names are spread and the leaders do the work.
const fullest = ordinary.map((label, i) => ({
  label,
  from: 40 + i * 1.5,
  to: 41 + ((i * 7) % 5) * 0.5,
  highlight: i === 2,
}));

// Each name and number is beside its own end: the label's centre is where its leader ends, the leader starts at the line's end,
// and leaders never cross.
const pinSlope = async (picture: Parameters<typeof slopeRows>[0], rows: typeof fullest) => {
  const on = await slopeRows(picture);
  expect(on).toHaveLength(rows.length);
  for (const [i, row] of on.entries()) {
    expect(row.from.name.map((n) => n.text).join(' ')).toBe(rows[i]!.label);
    expect(row.to.name.map((n) => n.text).join(' ')).toBe(rows[i]!.label);
    for (const [side, end] of [
      ['from', row.line.y1],
      ['to', row.line.y2],
    ] as const) {
      const s = row[side];
      const mid = s.name.reduce((sum, n) => sum + n.y + n.h / 2, 0) / s.name.length;
      expect(Math.abs(mid - s.centre), `${rows[i]!.label} name and number on one row`).toBeLessThan(
        12,
      );
      if (s.leader) {
        expect(s.leader.from).toBeCloseTo(end, 0);
        expect(Math.abs(s.leader.to - s.centre)).toBeLessThan(8);
      } else expect(Math.abs(end - s.centre)).toBeLessThan(8);
    }
  }
  // Higher value, higher on the page (smaller y), on both columns.
  const byFrom = [...on.keys()].sort((a, b) => rows[b]!.from - rows[a]!.from);
  for (const [k, i] of byFrom.entries())
    if (k > 0) expect(on[i]!.line.y1).toBeGreaterThanOrEqual(on[byFrom[k - 1]!]!.line.y1);
  // Order-keeping spread: the labels keep the order of their dots, so no two leaders cross.
  for (const side of ['from', 'to'] as const) {
    const sorted = [...on.keys()].sort(
      (a, b) =>
        (side === 'from' ? on[a]!.line.y1 - on[b]!.line.y1 : on[a]!.line.y2 - on[b]!.line.y2) ||
        a - b,
    );
    for (const [k, i] of sorted.entries())
      if (k > 0) expect(on[i]![side].centre).toBeGreaterThan(on[sorted[k - 1]!]![side].centre);
  }
  return on;
};

test('slope picture writes numbers whose order and size agree with the numbers as written', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Search', from: 0.212, to: 0.187 },
    { label: 'Checkout', from: 2.344, to: 2.346 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, unit: 's' }));

  const texts = (await boxesOf(picture)).map((b) => b.text);
  expect(
    texts.filter((t) => ['0.212 s', '0.187 s', '2.344 s', '2.346 s'].includes(t)),
  ).toHaveLength(4);
});

test('slope picture writes millions as one unit with one number of decimals', async ({
  mount,
  page,
}) => {
  const millions = [
    { label: 'Revenue', from: 1_240_000, to: 1_260_000 },
    { label: 'Cost', from: 400_000, to: 1_200_000 },
  ];
  const big = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows: millions, unit: undefined }),
  );
  const words = (await boxesOf(big)).map((b) => b.text);
  for (const text of ['1.24M', '1.26M', '0.4M', '1.2M']) expect(words).toContain(text);
});

for (const slot of ['column', 'image-points'] as const)
  test(`slope picture keeps two long headings apart at ${slot}`, async ({ mount, page }) => {
    const rows = [
      { label: 'Northwind coastal lane', from: 50, to: 60 },
      { label: 'Harbour inland rail', from: 55, to: 52 },
    ];
    {
      const picture = await drawFile(
        mount,
        page,
        app,
        fileFor(KIND, { slot }, { rows, from: 'January 2026 avg', to: 'December 26 avgs' }),
      );
      await noError(page);
      const boxes = await boxesOf(picture);
      const left = boxes.find((b) => b.text === 'January 2026 avg')!;
      const right = boxes.find((b) => b.text === 'December 26 avgs')!;
      expect(left.x + left.w + 20, `${slot}: headings apart`).toBeLessThanOrEqual(right.x);
      // Each heading stays over its own column: the left one ends near the left column, the right one starts near the right.
      const on = await slopeRows(picture);
      const origin = (await picture.boundingBox())!;
      expect(Math.abs(left.x + left.w - origin.x - on[0]!.line.x1)).toBeLessThan(40);
      expect(Math.abs(right.x - origin.x - on[0]!.line.x2)).toBeLessThan(40);
    }
  });

for (const slot of ['image-points', 'column'] as const) {
  test(`slope picture with eight ordinary names in the ${slot} slot is drawn readable, one name to a row`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(KIND, { slot }, { rows: fullest, unit: '%' }),
    );

    await noError(page);
    expect((await picture.boundingBox())!.width).toBe(SLOT_SIZE[slot].width);
    const on = await pinSlope(picture, fullest);
    for (const row of on)
      for (const s of [row.from, row.to]) {
        expect(s.fontSize).toBeGreaterThanOrEqual(22);
        // A name that fits on one line is on one line: at most the longest names take two.
        expect(s.name.length).toBeLessThanOrEqual(2);
      }
    // The names that are short enough are written on one line at both ends; at image-points that is every name.
    for (const i of slot === 'image-points' ? [0, 1, 2, 3, 4, 5, 6, 7] : [2, 4, 5, 6]) {
      expect(on[i]!.from.name, `${fullest[i]!.label} left`).toHaveLength(1);
      expect(on[i]!.to.name, `${fullest[i]!.label} right`).toHaveLength(1);
    }
    const boxes = await boxesOf(picture);
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
  });
}

test('slope picture refuses headings that cannot keep apart, with words that say what to change', async ({
  mount,
  page,
}) => {
  const rows = fullest.slice(0, 3);
  await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { slot: 'column' },
      { rows, from: 'WWWWWWWWWWWWWWWW', to: 'WWWWWWWWWWWWWWWW', unit: 'WWWWWWWW' },
    ),
  ).catch(() => undefined);

  expect(await refusal(page)).toBe(
    "Rendering failed: The slope picture doesn't fit this slot: shorten the row names or the two headings, use fewer rows, or put it in a wider slot.",
  );
});

for (const [name, tokens] of [
  ['light', undefined],
  ['dark', 'dark'],
  ['Midnight', 'midnight'],
] as const) {
  test(`slope picture keeps the quiet lines visible and behind the highlighted one on ${name}`, async ({
    mount,
    page,
  }) => {
    const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
    const overrides =
      tokens === 'dark'
        ? { surface: 'dark' }
        : tokens === 'midnight'
          ? {
              look: {
                ...sampleDeck.look,
                palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
              },
            }
          : {};
    const picture = await drawFile(mount, page, app, fileFor(KIND, overrides));

    const on = await slopeRows(picture);
    const card = await picture.locator('circle').first().getAttribute('stroke');
    const lead = on.find((r) => r.line.lead)!;
    for (const row of on.filter((r) => !r.line.lead)) {
      const ratio = contrastRatio(row.line.stroke, card!);
      expect(ratio, `${name} quiet line on the card`).toBeGreaterThanOrEqual(1.5);
      expect(ratio).toBeLessThan(contrastRatio(lead.line.stroke, card!));
    }
    const order = await picture
      .locator('g[data-slope]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-lead')));
    expect(order.at(-1)).toBe('true');
  });
}

test('screenshot: slope picture with eight ordinary names in the image-points slot', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-points' }, { rows: fullest, unit: '%' }),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('slope-fullest-image-points.png');
});

test('screenshot: slope picture with eight ordinary names in the column slot', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows: fullest, unit: '%' }),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('slope-fullest-column.png');
});

// How far the lowest dot, the lowest name and the two thin guide lines stand above the picture's bottom edge (SW-1659).
const bottomAir = (picture: Awaited<ReturnType<typeof drawFile>>) =>
  picture.evaluate((el) => {
    const origin = el.getBoundingClientRect();
    const dots = Array.from(el.querySelectorAll('circle')).map((c) => Number(c.getAttribute('cy')));
    const guides = Array.from(el.querySelectorAll('svg > line')).map((l) =>
      Number(l.getAttribute('y2')),
    );
    const names = Array.from(el.querySelectorAll('[data-name]')).map((n) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      return r.getBoundingClientRect().bottom - origin.top;
    });
    return {
      height: origin.height,
      dot: origin.height - Math.max(...dots),
      guide: origin.height - Math.min(...guides),
      name: origin.height - Math.max(...names),
    };
  });

test('slope picture at the image slot keeps its lowest name and dot off the bottom edge, and ends the guide lines with the same air', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const air = await bottomAir(picture);
  expect(air.dot).toBeGreaterThanOrEqual(36);
  expect(air.name).toBeGreaterThanOrEqual(16);
  expect(air.guide).toBeGreaterThanOrEqual(16);
  expect(air.guide).toBeLessThan(air.dot);
});

// Eight names that each need two lines, with values that sit close, so the column slot is as full as the picture takes.
const crowded = [
  'Northwind coastal lines',
  'Harbour inland rail line',
  'Sam Rivera team people',
  'Lighthouse air cargo co',
  'Quayside depot storage',
  'Marina ferry line north',
  'Dockside storage yards',
  'Canal barge route east',
].map((label, i) => ({ label, from: 40 + i * 0.2, to: 41 + i * 0.1, highlight: i === 2 }));

test('slope picture with eight crowded names in the column slot is still drawn, never nearer the bottom than before', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows: crowded, unit: '%' }),
  );

  await noError(page);
  const air = await bottomAir(picture);
  expect(air.dot).toBeGreaterThanOrEqual(19);
  expect(air.name).toBeGreaterThanOrEqual(0);
});
