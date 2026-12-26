import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { SLOT_SIZE, boxesOf, drawFile, fileFor, noError, overlap, refusal } from './changeSpec';

const app = <AppRoutes />;
const KIND = 'confidence-interval';
const REFUSED =
  "The confidence interval picture doesn't fit this slot: shorten the row names, the unit, the period or the name of what is counted, use fewer rows, or put it in a wider slot.";

type Picture = ReturnType<Page['getByTestId']>;

const row = (label: string, n: number, effect: number, low: number, high: number) => ({
  label,
  n,
  effect,
  low,
  high,
});

const eight = [
  row('Conversion, phone', 16400, 2.6, 1.7, 3.5),
  row('Conversion, desktop', 9800, 1.5, 0.3, 2.7),
  row('Conversion, tablet', 1800, -0.9, -3.7, 1.9),
  row('New visitors', 15100, 3.0, 2.0, 4.0),
  row('Returning visitors', 12900, 0.8, -0.2, 1.8),
  row('Paid with a wallet', 7300, -1.9, -3.1, -0.7),
  row('Paid by card', 19200, 2.4, 1.6, 3.2),
  row('Guest checkout', 5400, 0.4, -1.2, 2.0),
];

const downData = {
  unit: 'min',
  of: 'builds',
  period: '21 days',
  better: 'down',
  rows: [
    row('Remote cache', 5200, -3.4, -4.6, -2.2),
    row('Newer compiler', 4900, 0.6, -0.7, 1.9),
    row('Extra checks', 5100, 2.1, 0.9, 3.3),
  ],
};

const textsOf = async (picture: Picture) => (await boxesOf(picture)).map((b) => b.text);
const verdictsOf = (picture: Picture) => picture.locator('[data-verdict]').allTextContents();

// No two texts touch, and none leaves the picture.
async function expectClear(picture: Picture, atLeast: number) {
  const frame = (await picture.boundingBox())!;
  const boxes = await boxesOf(picture);
  expect(boxes.length).toBeGreaterThanOrEqual(atLeast);
  for (const [i, a] of boxes.entries()) {
    expect(a.x, `${a.text} left of the picture`).toBeGreaterThanOrEqual(frame.x);
    expect(a.x + a.w, `${a.text} right of the picture`).toBeLessThanOrEqual(frame.x + frame.width);
    expect(a.y, `${a.text} above the picture`).toBeGreaterThanOrEqual(frame.y);
    expect(a.y + a.h, `${a.text} under the picture`).toBeLessThanOrEqual(frame.y + frame.height);
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text} ${JSON.stringify([a, b])}`).toBe(false);
  }
}

// No range's words reach across the line at 0, and those of a bar on one side of 0 are on that side.
async function expectRangesBesideZero(picture: Picture, rows: number) {
  const zero = (await picture.locator('[data-no-change]').boundingBox())!;
  const ranges = picture.locator('[data-range]');
  await expect(ranges).toHaveCount(rows);
  for (const range of await ranges.all()) {
    const box = (await range.boundingBox())!;
    const [low, high] = (await range.textContent())!
      .split(' to ')
      .map((end) => Number(end.replace('−', '-')));
    const isLeft = box.x + box.width <= zero.x;
    const isRight = box.x >= zero.x + zero.width;
    expect(isLeft || isRight).toBe(true);
    if (low! > 0) expect(isRight, `${low} to ${high}`).toBe(true);
    if (high! < 0) expect(isLeft, `${low} to ${high}`).toBe(true);
  }
}

test('confidence-interval picture draws every name, count, effect, range and result, the period and the level', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const texts = await textsOf(picture);
  for (const text of [
    '14 days. Bars show the 95% confidence interval',
    'No change',
    'All visitors',
    '28,000 people',
    'Phone',
    '16,400 people',
    'Desktop',
    '9,800 people',
    'Tablet',
    '1,800 people',
    '+2.0 pts',
    '+2.6 pts',
    '+1.5 pts',
    '−0.9 pts',
    '+1.3 to +2.7',
    '+1.7 to +3.5',
    '+0.3 to +2.7',
    '−3.7 to +1.9',
    'Better',
    'No clear change',
    '← Worse',
    'Better →',
    '0',
  ])
    expect(texts).toContain(text);
});

test('confidence-interval picture puts each bar end and disc at its value and No change at 0', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const ticks = await picture.locator('[data-tick]').evaluateAll((nodes) =>
    nodes.map((n) => ({
      value: Number(n.getAttribute('data-tick')!.replace('−', '-')),
      x: Number(n.getAttribute('x')),
    })),
  );
  const zero = ticks.find((t) => t.value === 0)!.x;
  const other = ticks.find((t) => t.value !== 0)!;
  const at = (value: number) => zero + (value * (other.x - zero)) / other.value;
  const sample = [
    [2.0, 1.3, 2.7],
    [2.6, 1.7, 3.5],
    [1.5, 0.3, 2.7],
    [-0.9, -3.7, 1.9],
  ];
  for (const [i, [effect, low, high]] of sample.entries()) {
    const bar = picture.locator(`[data-bar="${i}"]`);
    const x = Number(await bar.getAttribute('x'));
    expect(x).toBeCloseTo(at(low!), 4);
    expect(x + Number(await bar.getAttribute('width'))).toBeCloseTo(at(high!), 4);
    const disc = picture.locator(`[data-disc="${i}"]`);
    expect(Number(await disc.getAttribute('cx'))).toBeCloseTo(at(effect!), 4);
  }
  expect(Number(await picture.locator('[data-no-change]').getAttribute('x1'))).toBeCloseTo(zero, 4);
  const heading = (await picture.getByText('No change', { exact: true }).boundingBox())!;
  const line = (await picture.locator('[data-no-change]').boundingBox())!;
  expect(heading.x + heading.width / 2).toBeCloseTo(line.x + line.width / 2, 0);
});

const sided = [
  row('Above zero', 100, 2, 1, 3),
  row('Below zero', 100, -2, -3, -1),
  row('Across zero', 100, 0.5, -1, 2),
  row('Low on zero', 100, 1, 0, 2),
  row('High on zero', 100, -1, -2, 0),
];

test('confidence-interval picture says Better, Worse and No clear change from the side of 0', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows: sided }));

  expect(await verdictsOf(picture)).toEqual([
    'Better',
    'Worse',
    'No clear change',
    'No clear change',
    'No clear change',
  ]);
  const fills = await picture
    .locator('[data-disc]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('fill')));
  expect(new Set(fills.slice(0, 3)).size).toBe(3);
});

test('confidence-interval picture swaps the results and the directions when better is down', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows: sided, better: 'down' }),
  );

  expect(await verdictsOf(picture)).toEqual([
    'Worse',
    'Better',
    'No clear change',
    'No clear change',
    'No clear change',
  ]);
  await expect(picture.locator('[data-direction="left"]')).toHaveText('← Better');
  await expect(picture.locator('[data-direction="right"]')).toHaveText('Worse →');
});

test('confidence-interval picture keeps every text clear of every other in each slot', async ({
  mount,
  page,
}) => {
  // One mount per test, so every slot is one file after another on the same page.
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'image' }));
  // Each file has a level of its own, so the checks wait for it and not for the drawing before it.
  let level = 80;
  for (const slot of Object.keys(SLOT_SIZE) as (keyof typeof SLOT_SIZE)[]) {
    for (const surface of ['light', 'dark']) {
      level += 1;
      await page
        .getByTestId('picture-file')
        .setInputFiles(fileFor(KIND, { slot, surface }, { level }));
      await expect(picture.locator('figcaption')).toContainText(`the ${level}% confidence`);
      await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
      await expect(picture.locator('[data-verdict]')).toHaveCount(4);
      await noError(page);
      expect((await picture.boundingBox())!.width).toBe(SLOT_SIZE[slot].width);
      await expectClear(picture, 20);
      await expectRangesBesideZero(picture, 4);
    }
  }
});

test('confidence-interval picture draws eight rows with 28-character names in image', async ({
  mount,
  page,
}) => {
  const rows = eight.map((r, i) => ({ ...r, label: `Checkout conversion, group ${i + 1}` }));
  expect(rows[0]!.label).toHaveLength(28);
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows }));

  await noError(page);
  await expect(picture.locator('[data-counted-name]')).toHaveCount(8);
  await expect(picture.locator('[data-counted-heading]')).toHaveText('People');
  await expectClear(picture, 40);
  await expectRangesBesideZero(picture, 8);
});

test('confidence-interval picture draws eight rows in column', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows: eight }),
  );

  await noError(page);
  await expect(picture.locator('[data-verdict]')).toHaveCount(8);
  await expectClear(picture, 40);
  await expectRangesBesideZero(picture, 8);
});

test('confidence-interval picture keeps a short bar, a huge one and rows at both ends readable', async ({
  mount,
  page,
}) => {
  const rows = [
    row('Tiny, just above', 100, 0.02, 0.01, 0.03),
    row('Tiny, across', 100, 0, -0.02, 0.01),
    row('A hundred times wider', 100, 1, -2, 4),
    row('At the top end', 100, 4, 3.9, 4),
    row('At the bottom end', 100, -2, -2, -1.9),
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { rows }));

  await noError(page);
  await expectClear(picture, 20);
  await expectRangesBesideZero(picture, 5);
});

test('confidence-interval picture draws ends that differ by a hair and refuses what it would write as 0', async ({
  mount,
  page,
}) => {
  const files = [[row('Search', 100, 0.3, 0.3, 0.1 + 0.2)]];
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  let level = 80;
  for (const slot of ['image', 'column']) {
    for (const rows of files) {
      level += 1;
      await page
        .getByTestId('picture-file')
        .setInputFiles(fileFor(KIND, { slot }, { rows, level }));
      await expect(picture.locator('figcaption')).toContainText(`the ${level}% confidence`);
      await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
      await noError(page);
      await expect(picture.locator('[data-verdict]')).toHaveCount(1);
      const positions = await picture.locator('svg').evaluate((svg) =>
        Array.from(svg.querySelectorAll('*')).flatMap((node) =>
          ['x', 'x1', 'x2', 'cx', 'width'].flatMap((name) => {
            const value = node.getAttribute(name);
            return value === null ? [] : [Number(value)];
          }),
        ),
      );
      expect(positions.length).toBeGreaterThan(10);
      for (const at of positions) {
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThanOrEqual(SLOT_SIZE[slot as 'image'].width);
      }
      await expectClear(picture, 8);
    }
  }
  const tiny = [row('Search', 100, 1.3, 4e-7, 2.7)];
  await page.getByTestId('picture-file').setInputFiles(fileFor(KIND, {}, { rows: tiny }));
  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /data\.rows\[0\]\.low: 4e-7 would be written as 0 in this picture/,
  );
  await expect(picture.locator('svg')).toHaveCount(0);
});

test('confidence-interval picture draws two column rows whose crossing bar needs room beside 0', async ({
  mount,
  page,
}) => {
  const rows = [
    row('Signed-in visitors, phone', 16400, -1.2345, -2.4567, -0.0123),
    row('Checkout completion rate', 17300, 0.8765, -0.2346, 1.9876),
  ];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { rows, unit: '%' }),
  );

  await noError(page);
  await expect(picture.locator('[data-verdict]')).toHaveCount(2);
  await expectClear(picture, 14);
  await expectRangesBesideZero(picture, 2);
});

const NAMES = [
  'New app, all users',
  'On the web, in May',
  'Paid by card in app',
  'Old users on the web',
  'Set up in the app, EU',
  'All who use it on web',
  'Buy now, pay in 3 goes',
  'Top 10 in the US, on web',
  'New to us, on a TV or so',
  'All web and app users too',
];

// Names of long words, which wrap the least.
const LONG_NAMES = [
  'Conversion, phone',
  'Returning visitors',
  'Signed-in visitors, phone',
  'Checkout completion rate',
  'Average order value',
  'Newsletter subscribers',
  'First-time customers',
  'Conversion, desktop',
];

// The same files on every run: a small generator with a fixed seed (Lehmer's), numbers to four decimals. About half the
// bars cross 0. With up to `mixedUpTo` rows, the others lie on either side of it and some names have long words. With
// more rows, the others of one file are all on the same side, above in one file and below in the next: wide bars wholly
// on both sides need room on both sides (D2), which long names and eight rows don't always leave.
function filesFor(rowCounts: number[], mixedUpTo: number, seed: number) {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  // The mixed files' own draws, so the files with more rows stay as they are.
  let mixedState = seed;
  const nextMixed = () => (mixedState = (mixedState * 48271) % 2147483647) / 2147483647;
  const four = (value: number) => Number(value.toFixed(4));
  const rowOf = (fileSide: 1 | -1, mixed: boolean) => {
    let name = NAMES[Math.floor(next() * NAMES.length)]!;
    const crosses = next() < 0.5;
    const first = crosses ? -(0.05 + next() * 1.5) : 0.01 + next();
    const second = crosses ? 0.05 + next() * 1.5 : first + 0.1 + next() * 2;
    const effect = first + next() * (second - first);
    let side = fileSide;
    if (mixed) {
      const names = [...NAMES, ...LONG_NAMES];
      name = names[Math.floor(nextMixed() * names.length)]!;
      side = nextMixed() < 0.5 ? 1 : -1;
    }
    const [low, high] = crosses || side === 1 ? [first, second] : [-second, -first];
    return row(
      name,
      1000 + Math.floor(next() * 19000),
      four(crosses || side === 1 ? effect : -effect),
      four(low),
      four(high),
    );
  };
  return rowCounts
    .flatMap((count) =>
      ['%', 'pts', 'ms'].flatMap((unit) =>
        ['people', 'sessions'].map((of) => ({ count, unit, of })),
      ),
    )
    .map(({ count, unit, of }, i) => ({
      unit,
      of,
      rows: Array.from({ length: count }, () => rowOf(i % 2 === 0 ? 1 : -1, count <= mixedUpTo)),
    }));
}

for (const [slot, rowCounts, mixedUpTo, seed] of [
  ['column', [2, 3, 4, 5], 4, 1930],
  ['image-right', [5, 6, 7, 8], 7, 1749],
] as const) {
  test(`confidence-interval picture draws every file of a sweep in ${slot}`, async ({
    mount,
    page,
  }) => {
    test.slow();
    expect([...NAMES, ...LONG_NAMES].every((name) => name.length >= 17 && name.length <= 25)).toBe(
      true,
    );
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }));
    let checked = 0;
    for (const [i, data] of filesFor([...rowCounts], mixedUpTo, seed).entries()) {
      const level = 60 + i;
      await page
        .getByTestId('picture-file')
        .setInputFiles(fileFor(KIND, { slot }, { ...data, level }));
      await expect(picture.locator('figcaption')).toContainText(`the ${level}% confidence`);
      await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
      await noError(page);
      await expect(picture.locator('[data-verdict]')).toHaveCount(data.rows.length);
      await expectClear(picture, 5 * data.rows.length + 4);
      await expectRangesBesideZero(picture, data.rows.length);
      checked += 1;
    }
    expect(checked).toBe(24);
  });
}

test('confidence-interval picture draws a low of 0.004 as Better and not as +0', async ({
  mount,
  page,
}) => {
  const rows = [row('Search', 100, 1.3, 0.004, 2.7)];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows }));

  await expect(picture.locator('[data-range="0"]')).toHaveText('+0.004 to +2.700');
  await expect(picture.locator('[data-verdict="0"]')).toHaveText('Better');
});

test('confidence-interval picture writes the level sent, a currency and no unit', async ({
  mount,
  page,
}) => {
  const rows = [row('Search', 100, 2.5, 2.5, 4)];
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { rows, unit: '$', level: 99.9 }),
  );
  await expect(picture.locator('[data-top-line]')).toHaveText(
    '14 days. Bars show the 99.9% confidence interval',
  );
  await expect(picture.locator('[data-effect="0"]')).toHaveText('+$2.5');

  for (const [data, level, effect] of [
    [{ unit: '%', level: 90 }, '90%', '+2.5%'],
    [{ unit: undefined, level: undefined }, '95%', '+2.5'],
    [{ unit: 'sessions' }, '95%', '+2.5 sessions'],
  ] as const) {
    await page.getByTestId('picture-file').setInputFiles(fileFor(KIND, {}, { rows, ...data }));
    await expect(picture.locator('[data-effect="0"]')).toHaveText(effect);
    await expect(picture.locator('[data-top-line]')).toContainText(level);
  }
});

test('confidence-interval picture refuses in words when the names cannot fit', async ({
  mount,
  page,
}) => {
  const rows = eight.map((r) => ({ ...r, label: 'W'.repeat(28) }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { rows }));

  expect(await refusal(page)).toContain(REFUSED);
  await expect(picture.locator('svg')).toHaveCount(0);
});

test('confidence-interval picture has its data in words that are not drawn', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('figcaption')).toHaveText(
    '14 days. Bars show the 95% confidence interval. ' +
      'All visitors, 28,000 people: +2.0 pts, +1.3 to +2.7, Better. ' +
      'Phone, 16,400 people: +2.6 pts, +1.7 to +3.5, Better. ' +
      'Desktop, 9,800 people: +1.5 pts, +0.3 to +2.7, Better. ' +
      'Tablet, 1,800 people: −0.9 pts, −3.7 to +1.9, No clear change.',
  );
});

const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
const shots: [
  title: string,
  name: string,
  overrides: Record<string, unknown>,
  data: Record<string, unknown>,
][] = [
  ['on a light slide', 'light', {}, {}],
  ['on a dark slide', 'dark', { slot: 'image-points', surface: 'dark' }, {}],
  ['with eight rows', 'eight', {}, { rows: eight }],
  ['in a column', 'column', { slot: 'column' }, {}],
  [
    'with one row',
    'one',
    { slot: 'image-points' },
    { rows: [row('All visitors', 28000, 2, 1.3, 2.7)] },
  ],
  ['when lower is better', 'down', { slot: 'image-points' }, downData],
  [
    'on Midnight with the light surface',
    'midnight',
    {
      look: {
        ...sampleDeck.look,
        palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
      },
    },
    {},
  ],
];

for (const [title, name, overrides, data] of shots) {
  test(`screenshot: confidence-interval picture ${title}`, async ({ mount, page }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, overrides, data));
    await noError(page);
    await expect(picture).toHaveScreenshot(`confidence-interval-${name}.png`);
  });
}
