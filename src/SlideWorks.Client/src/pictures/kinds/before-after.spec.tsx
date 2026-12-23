import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import {
  SLOT_SIZE,
  beforeAfterRows,
  boxesOf,
  drawFile,
  fileFor,
  noError,
  overlap,
  refusal,
} from './changeSpec';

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
  expect(texts).toContain('+8,999,999');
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
  await noError(page);
  await expect(picture).toHaveScreenshot('before-after-light.png');
});

test('screenshot: before-after picture on a dark slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await noError(page);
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

// Each row reads in its own band: its name, its two numbers, its change and its dots all sit at the row's own height.
const pinRows = async (picture: Parameters<typeof beforeAfterRows>[0], rows: typeof fullest) => {
  const on = await beforeAfterRows(picture);
  expect(on).toHaveLength(rows.length);
  const box = (await picture.boundingBox())!;
  for (const [i, row] of on.entries()) {
    const mid = (b: { y: number; h: number }) => b.y - box.y + b.h / 2;
    expect(
      row.label
        .map((l) => l.text)
        .join('')
        .replaceAll(' ', ''),
    ).toBe(rows[i]!.label.replaceAll(' ', ''));
    for (const part of [row.before, row.after, row.change, ...row.label])
      expect(Math.abs(mid(part) - row.y), `${part.text} in row ${i}`).toBeLessThan(
        row.label.length > 1 ? 40 : 8,
      );
    // Each dot is beside its own number: the lower value writes its number left of its dot, the higher right of its.
    const lowerIsBefore = rows[i]!.before <= rows[i]!.after;
    const [lower, higher] = lowerIsBefore ? ['before', 'after'] : ['after', 'before'];
    const at = (k: string) => row.dots[k as 'before' | 'after'] + box.x;
    expect(row[lower as 'before'].x + row[lower as 'before'].w).toBeLessThan(at(lower!));
    expect(row[higher as 'before'].x).toBeGreaterThan(at(higher!));
  }
  // One shared scale: a higher number is a dot further right, across rows and across the two dots.
  const dots = on.flatMap((row, i) => [
    { v: rows[i]!.before, x: row.dots.before },
    { v: rows[i]!.after, x: row.dots.after },
  ]);
  dots.sort((a, b) => a.v - b.v);
  for (const [i, d] of dots.entries())
    if (i > 0) expect(d.x).toBeGreaterThanOrEqual(dots[i - 1]!.x);
  return { on, box };
};

const noTextOverlaps = async (picture: Parameters<typeof boxesOf>[0]) => {
  const boxes = await boxesOf(picture);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
  return boxes;
};

test('before-after picture keeps the same side margin as the other pictures', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const box = (await picture.boundingBox())!;
  const boxes = await boxesOf(picture);
  expect(Math.min(...boxes.map((b) => b.x)) - box.x).toBeGreaterThanOrEqual(23);
  expect(box.x + box.width - Math.max(...boxes.map((b) => b.x + b.w))).toBeGreaterThanOrEqual(23);
});

test('before-after picture writes small numbers and their change from the numbers as written', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Search', before: 0.212, after: 0.187 },
    { label: 'Checkout', before: 2.344, after: 2.346 },
    { label: 'Inventory', before: 0.004, after: 0.002 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, unit: 's' }));

  const on = await beforeAfterRows(picture);
  expect(on.map((r) => [r.before.text, r.after.text, r.change.text, r.verdict])).toEqual([
    ['0.212 s', '0.187 s', '−0.025 s', 'good'],
    ['2.344 s', '2.346 s', '+0.002 s', 'bad'],
    ['0.004 s', '0.002 s', '−0.002 s', 'good'],
  ]);
  await expect(picture.locator('figcaption')).toContainText('+0.002 s (worse)');
});

test('before-after picture writes millions with one unit and a change that agrees with them', async ({
  mount,
  page,
}) => {
  const rows = [{ label: 'Revenue', before: 1_240_000, after: 1_260_000 }];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows, unit: undefined, better: 'up' }),
  );

  const [row] = await beforeAfterRows(picture);
  expect([row!.before.text, row!.after.text, row!.change.text]).toEqual([
    '1.24M',
    '1.26M',
    '+0.02M',
  ]);
  expect(row!.verdict).toBe('good');
});

test('before-after picture shows both dots when two values are equal or close', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Search', before: 50, after: 50.4 },
    { label: 'Checkout', before: 0, after: 100 },
    { label: 'Pricing', before: 70, after: 70 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, unit: undefined }));

  // The before dot is a ring around the after dot: wider, hollow, so it shows when the two lie on each other.
  const dots = await picture.locator('circle[data-dot]').evaluateAll((nodes) =>
    nodes.map((n) => ({
      kind: n.getAttribute('data-dot'),
      row: n.getAttribute('data-row'),
      r: Number(n.getAttribute('r')),
      fill: n.getAttribute('fill'),
    })),
  );
  for (const row of ['0', '2']) {
    const before = dots.find((d) => d.kind === 'before' && d.row === row)!;
    const after = dots.find((d) => d.kind === 'after' && d.row === row)!;
    expect(before.r).toBeGreaterThan(after.r + 2);
    expect(before.fill).not.toBe(after.fill);
  }
});

test('before-after picture keeps the dots in order at column with long numbers', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'WAREHOUSE MANAGEMENT ROLLOUT', before: 123456.78, after: 654321.12 },
    { label: 'Northwind', before: 845200.5, after: 212400.25 },
  ];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows, unit: '€', better: 'up' }),
  );

  await noError(page);
  const { on } = await pinRows(
    picture,
    rows.map((r) => ({ ...r })),
  );
  const xs = on.flatMap((r) => [r.dots.before, r.dots.after]);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(160);
  await noTextOverlaps(picture);
});

test('before-after picture spreads ordinary amounts so the two dots of a row can be told apart at column', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'Northwind', before: 98450.75, after: 121300.5 },
    { label: 'Harbour', before: 45200.5, after: 31400.25 },
  ];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows, unit: '€', better: 'up' }),
  );

  await noError(page);
  const { on } = await pinRows(
    picture,
    rows.map((r) => ({ ...r })),
  );
  for (const row of on) expect(Math.abs(row.dots.before - row.dots.after)).toBeGreaterThan(26);
  await noTextOverlaps(picture);
});

test('before-after picture gives a row name that wraps its own row and overlaps no neighbour', async ({
  mount,
  page,
}) => {
  const rows = [
    { label: 'WAREHOUSE MANAGEMENT ROLLOUT', before: 12, after: 9 },
    { label: 'WAREHOUSE MANAGEMENT ROLLOUT', before: 8, after: 7 },
    { label: 'Northwind', before: 5, after: 6 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { rows }));

  await noError(page);
  await pinRows(picture, rows);
  await noTextOverlaps(picture);
});

test('before-after picture writes long Japanese names over more lines inside their rows at image-points', async ({
  mount,
  page,
}) => {
  const rows = fullest.map((r, i) => ({
    ...r,
    label: i === 2 || i === 3 ? '港湾管理システムの保守と運用業務の改善計画案件' : r.label,
  }));
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-points' }, { rows, unit: 'min' }),
  );

  await noError(page);
  await pinRows(picture, rows);
  await noTextOverlaps(picture);
});

test('before-after picture refuses names it cannot place, with words that say what to change', async ({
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
      { rows, unit: 'WWWWWWWW', before: 'WWWWWWWWWWWWWWWW', after: 'WWWWWWWWWWWWWWWW' },
    ),
  ).catch(() => undefined);

  expect(await refusal(page)).toBe(
    "Rendering failed: The before-after picture doesn't fit this slot: shorten the row names, the numbers or the two headings, use fewer rows, or put it in a wider slot.",
  );
});

for (const slot of ['image-points', 'column'] as const) {
  test(`before-after picture with eight rows in the ${slot} slot is drawn with every text in its row`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(KIND, { slot }, { rows: fullest, unit: 'min' }),
    );

    await noError(page);
    const { on, box } = await pinRows(picture, fullest);
    expect(box.width).toBe(SLOT_SIZE[slot].width);
    // Better is down: every row fell, so every change is good and written with its sign.
    for (const [i, row] of on.entries()) {
      expect(row.verdict).toBe('good');
      expect(row.change.text).toMatch(/^−/);
      expect(row.change.colour).toBe(on[0]!.change.colour);
      expect(row.after.text).toMatch(/^\d+(\.\d+)?( min)?$/);
      expect(i).toBeGreaterThanOrEqual(0);
    }
    await noTextOverlaps(picture);
  });
}

test('before-after picture colours each change by its own verdict', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const on = await beforeAfterRows(picture);
  const byVerdict = new Map<string, Set<string>>();
  for (const row of on) {
    const colours = byVerdict.get(row.verdict!) ?? new Set<string>();
    colours.add(row.change.colour);
    byVerdict.set(row.verdict!, colours);
  }
  expect([...byVerdict.keys()].sort()).toEqual(['bad', 'good', 'none']);
  for (const colours of byVerdict.values()) expect(colours.size).toBe(1);
  expect(new Set([...byVerdict.values()].map((c) => [...c][0])).size).toBe(3);
  expect(on.map((r) => r.change.text)).toEqual([
    '−28 min',
    '−27 min',
    '−15 min',
    '+2 min',
    '0 min',
  ]);
});

test('screenshot: before-after picture with eight rows in the image-points slot', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-points' }, { rows: fullest, unit: 'min' }),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('before-after-fullest-image-points.png');
});

test('screenshot: before-after picture with eight rows in the column slot', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows: fullest, unit: 'min' }),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('before-after-fullest-column.png');
});

test('screenshot: before-after picture with small numbers', async ({ mount, page }) => {
  const rows = [
    { label: 'Search', before: 0.212, after: 0.187 },
    { label: 'Checkout', before: 2.344, after: 2.346 },
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, unit: 's' }));
  await noError(page);
  await expect(picture).toHaveScreenshot('before-after-small-numbers.png');
});

test('screenshot: before-after picture with millions and a small change', async ({
  mount,
  page,
}) => {
  const rows = [{ label: 'Revenue', before: 1_240_000, after: 1_260_000 }];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows, unit: undefined, better: 'up' }),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('before-after-millions.png');
});

test('before-after picture draws the after dot 20 px across inside the before ring, and the legend with the same marks', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await noError(page);

  // What is drawn: each circle's fill and stroke, as its attributes say.
  const marks = await picture.locator('circle[data-dot]').evaluateAll((nodes) =>
    nodes.map((n) => ({
      kind: n.getAttribute('data-dot')!,
      r: Number(n.getAttribute('r')),
      stroke: Number(n.getAttribute('stroke-width') ?? 0),
    })),
  );
  const ring = marks.find((m) => m.kind === 'before')!;
  const disc = marks.find((m) => m.kind === 'after')!;
  expect(disc.r * 2 + disc.stroke).toBe(20);
  // The hole of the ring is where the stroke ends; the disc, with the card's own edge, fits in it.
  expect(disc.r).toBeLessThanOrEqual(ring.r - ring.stroke / 2);
  const outer = ring.r * 2 + ring.stroke;
  // The legend's marks are the same two, to the pixel.
  const legend = await picture.locator('[data-header] i').evaluateAll((nodes) =>
    nodes.map((n) => {
      const b = n.getBoundingClientRect();
      return { w: b.width, h: b.height };
    }),
  );
  expect(legend).toEqual([
    { w: outer, h: outer },
    { w: 20, h: 20 },
  ]);
});

for (const count of [1, 2] as const) {
  test(`before-after picture keeps ${count} row${count === 1 ? '' : 's'} at most 120 px tall, centred in the slot`, async ({
    mount,
    page,
  }) => {
    const rows = fullest.slice(0, count);
    const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, unit: undefined }));
    await noError(page);
    const box = (await picture.boundingBox())!;
    const on = await beforeAfterRows(picture);
    expect(on).toHaveLength(count);
    const header = await picture
      .locator('[data-header]')
      .evaluate((n) => ({
        top: n.getBoundingClientRect().top,
        h: n.getBoundingClientRect().height,
      }));
    const top = header.top - box.y;
    // The row pitch, from the header's foot to the first row's middle and between rows.
    const pitch = count === 1 ? (on[0]!.y - (top + header.h)) * 2 : on[1]!.y - on[0]!.y;
    expect(pitch).toBeLessThanOrEqual(121);
    expect(pitch).toBeGreaterThan(100);
    // The block, from the top of its header to the foot of its last row, has as much air above as below.
    const foot = top + header.h + pitch * count;
    expect(Math.abs(top - (box.height - foot))).toBeLessThanOrEqual(2);
  });
}
