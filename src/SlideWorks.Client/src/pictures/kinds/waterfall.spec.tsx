import { test, expect } from '@playwright/experimental-ct-react';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { drawFile, fileFor, noError, refusal } from './changeSpec';

const app = <AppRoutes />;
const KIND = 'waterfall';

type Box = { x: number; y: number; w: number; h: number };
type Seen = {
  bars: (Box & { kind: string; verdict: string; fill: string })[];
  joins: { x1: number; x2: number; y: number }[];
  base: number;
  values: (Box & { text: string; colour: string; size: number })[];
  names: (Box & { lines: string[] })[];
  size: { w: number; h: number };
};

// Everything the picture draws, in picture pixels.
const seen = (picture: Awaited<ReturnType<typeof drawFile>>) =>
  picture.evaluate((el): Seen => {
    const origin = el.getBoundingClientRect();
    const rel = (b: DOMRect) => ({ x: b.x - origin.x, y: b.y - origin.y, w: b.width, h: b.height });
    const text = (n: Element) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      return rel(r.getBoundingClientRect());
    };
    const num = (e: Element, k: string) => Number(e.getAttribute(k));
    return {
      bars: Array.from(el.querySelectorAll('rect[data-bar]')).map((e) => ({
        x: num(e, 'x'),
        y: num(e, 'y'),
        w: num(e, 'width'),
        h: num(e, 'height'),
        kind: e.getAttribute('data-kind')!,
        verdict: e.getAttribute('data-verdict')!,
        fill: e.getAttribute('fill')!,
      })),
      joins: Array.from(el.querySelectorAll('line[data-join]')).map((e) => ({
        x1: num(e, 'x1'),
        x2: num(e, 'x2'),
        y: num(e, 'y1'),
      })),
      base: num(el.querySelector('line[data-base]')!, 'y1'),
      values: Array.from(el.querySelectorAll('[data-value]')).map((e) => ({
        ...text(e),
        text: e.textContent ?? '',
        colour: getComputedStyle(e).color,
        size: parseFloat(getComputedStyle(e).fontSize),
      })),
      names: Array.from(el.querySelectorAll('[data-name]')).map((e) => {
        const lines = Array.from(e.children);
        const boxes = lines.map(text);
        const x = Math.min(...boxes.map((b) => b.x));
        const right = Math.max(...boxes.map((b) => b.x + b.w));
        const y = Math.min(...boxes.map((b) => b.y));
        const bottom = Math.max(...boxes.map((b) => b.y + b.h));
        return { x, y, w: right - x, h: bottom - y, lines: lines.map((l) => l.textContent ?? '') };
      }),
      size: { w: origin.width, h: origin.height },
    };
  });

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// No text over text, over a column, over a joining line or the base line, and none outside the picture.
function expectClear(s: Seen) {
  const texts = [
    ...s.values.map((v, i) => ({ ...v, id: `value ${i}` })),
    ...s.names.map((n, i) => ({ ...n, id: `name ${i}` })),
  ];
  texts.forEach((a, i) => {
    expect(a.x, `${a.id} left`).toBeGreaterThanOrEqual(0);
    expect(a.y, `${a.id} top`).toBeGreaterThanOrEqual(0);
    expect(a.x + a.w, `${a.id} right`).toBeLessThanOrEqual(s.size.w);
    expect(a.y + a.h, `${a.id} bottom`).toBeLessThanOrEqual(s.size.h);
    texts.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.id} over ${b.id}`).toBe(false));
    s.bars.forEach((bar, k) => expect(overlap(a, bar), `${a.id} over column ${k}`).toBe(false));
    s.joins.forEach((j, k) =>
      expect(
        overlap(a, { x: j.x1, y: j.y - 1, w: j.x2 - j.x1, h: 2 }),
        `${a.id} over line ${k}`,
      ).toBe(false),
    );
    expect(
      overlap(a, { x: 0, y: s.base - 1, w: s.size.w, h: 2 }),
      `${a.id} over the base line`,
    ).toBe(false);
  });
}

const SAMPLE_VALUES = ['2,480 ms', '−520', '−610', '−390', '+140', '−280', '820 ms'];
const SAMPLE_NAMES = [
  'January',
  'Smaller images',
  'Edge cache',
  'Old scripts removed',
  'Consent banner',
  'Batched queries',
  'December',
];

test('waterfall writes the start, every change with its sign and the worked out end over their own columns', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const s = await seen(picture);
  expect(s.values.map((v) => v.text)).toEqual(SAMPLE_VALUES);
  s.values.forEach((v, i) => {
    expect(
      Math.abs(v.x + v.w / 2 - (s.bars[i]!.x + s.bars[i]!.w / 2)),
      `value ${i} centre`,
    ).toBeLessThan(2);
    expect(v.size).toBeGreaterThanOrEqual(20);
  });
  expect(s.bars.map((b) => b.kind)).toEqual([
    'start',
    'step',
    'step',
    'step',
    'step',
    'step',
    'end',
  ]);
  expectClear(s);
});

test('waterfall draws each column at its running total and joins it to the next', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const s = await seen(picture);
  const totals = [2480, 1960, 1350, 960, 1100, 820];
  // 1 unit is the same number of pixels everywhere: the start column runs from the base to 2,480.
  const px = (s.base - s.bars[0]!.y) / 2480;
  totals.forEach((total, i) => {
    const bar = s.bars[i]!;
    const level = i === 0 || i === 4 ? bar.y : bar.y + bar.h;
    // The level a column ends at: its top when it is the start or a rise, its bottom when it is a fall.
    expect(level, `total ${i}`).toBeCloseTo(s.base - total * px, 0);
  });
  expect(s.bars[6]!.y).toBeCloseTo(s.base - 820 * px, 0);
  expect(s.bars[6]!.y + s.bars[6]!.h).toBeCloseTo(s.base, 0);
  totals.forEach((total, i) =>
    expect(s.joins[i]!.y, `join ${i}`).toBeCloseTo(s.base - total * px, 0),
  );
  expect(s.bars[1]!.h).toBeCloseTo(520 * px, 0);
  expect(s.bars[2]!.h).toBeCloseTo(610 * px, 0);
  expect(s.bars[4]!.h).toBeCloseTo(140 * px, 0);
  s.joins.forEach((j, i) => {
    expect(j.x1).toBeCloseTo(s.bars[i]!.x + s.bars[i]!.w, 0);
    expect(j.x2).toBeCloseTo(s.bars[i + 1]!.x, 0);
  });
});

test('waterfall draws a change in the good colour when it goes the better way and the bad colour when it does not', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const s = await seen(picture);
  expect(s.bars.map((b) => b.verdict)).toEqual([
    'none',
    'good',
    'good',
    'good',
    'bad',
    'good',
    'none',
  ]);
  const fills = s.bars.map((b) => b.fill);
  expect(new Set([fills[1], fills[2], fills[3], fills[5]]).size).toBe(1);
  expect(fills[4]).not.toBe(fills[1]);
  expect(fills[0]).not.toBe(fills[6]);
  expect(
    new Set([s.values[1]!.colour, s.values[2]!.colour, s.values[3]!.colour, s.values[5]!.colour])
      .size,
  ).toBe(1);
  expect(s.values[4]!.colour).not.toBe(s.values[1]!.colour);
});

test('waterfall with better up draws the same rises in the good colour and the falls in the bad', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { better: 'up' }));

  const s = await seen(picture);
  expect(s.bars.map((b) => b.verdict)).toEqual([
    'none',
    'bad',
    'bad',
    'bad',
    'good',
    'bad',
    'none',
  ]);
  expect(s.values.map((v) => v.text)).toEqual(SAMPLE_VALUES);
});

test('waterfall wraps each name to at most two lines under its own column, below the base line', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const s = await seen(picture);
  expect(s.names.map((n) => n.lines.join(' '))).toEqual(SAMPLE_NAMES);
  s.names.forEach((n, i) => {
    expect(n.lines.length).toBeLessThanOrEqual(2);
    expect(
      Math.abs(n.x + n.w / 2 - (s.bars[i]!.x + s.bars[i]!.w / 2)),
      `name ${i} centre`,
    ).toBeLessThan(2);
    expect(n.y).toBeGreaterThan(s.base);
  });
});

test('waterfall says every column, change and total in words', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const words = await picture.locator('figcaption').textContent();
  expect(words).toBe(
    'January: 2,480 ms. Smaller images: −520 ms (better), total 1,960 ms. Edge cache: −610 ms (better), total 1,350 ms. Old scripts removed: −390 ms (better), total 960 ms. Consent banner: +140 ms (worse), total 1,100 ms. Batched queries: −280 ms (better), total 820 ms. December: 820 ms.',
  );
  await expect(picture.locator('figure')).toHaveAttribute(
    'aria-label',
    'Waterfall, 5 changes from 2,480 ms to 820 ms',
  );
});

test('waterfall draws a step of 0 as a thin mark written 0 with no sign and no colour', async ({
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
        start: { label: 'Before', value: 100 },
        steps: [
          { label: 'Same', change: 0 },
          { label: 'Less', change: -40 },
        ],
      },
    ),
  );

  const s = await seen(picture);
  expect(s.values.map((v) => v.text)).toEqual(['100 ms', '0', '−40', '60 ms']);
  expect(s.bars[1]!.verdict).toBe('none');
  expect(s.bars[1]!.h).toBeGreaterThanOrEqual(4);
  expect(s.bars[1]!.fill).not.toBe(s.bars[2]!.fill);
  expect(s.bars[1]!.fill).not.toBe(s.bars[3]!.fill);
  expectClear(s);
});

test('waterfall that goes below zero keeps its base line at zero with columns and labels clear of it', async ({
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
        start: { label: 'Cash', value: 50 },
        unit: '$',
        better: 'up',
        steps: [
          { label: 'Rent', change: -80 },
          { label: 'Sale', change: 20 },
          { label: 'Tax', change: -15 },
        ],
      },
    ),
  );

  await noError(page);
  const s = await seen(picture);
  expect(s.values.map((v) => v.text)).toEqual(['$50', '−80', '+20', '−15', '−$25']);
  // Cash is better up: the rent and the tax are bad, the sale is good.
  expect(s.bars.map((b) => b.verdict)).toEqual(['none', 'bad', 'good', 'bad', 'none']);
  // The start column stands on the base line; the lowest total hangs below it and the names are under everything.
  expect(s.bars[0]!.y + s.bars[0]!.h).toBeCloseTo(s.base, 0);
  expect(s.bars[1]!.y + s.bars[1]!.h).toBeGreaterThan(s.base + 10);
  const lowest = Math.max(...s.bars.map((b) => b.y + b.h));
  s.names.forEach((n) => expect(n.y).toBeGreaterThan(lowest));
  expect(s.base).toBeLessThan(lowest - 10);
  expectClear(s);
});

test('waterfall shows a tiny change next to millions as a visible mark with its own words', async ({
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
        start: { label: 'Start', value: 2_480_000 },
        unit: undefined,
        steps: [
          { label: 'Small', change: 140 },
          { label: 'Big', change: -520_000 },
        ],
      },
    ),
  );

  const s = await seen(picture);
  expect(s.values.map((v) => v.text)).toEqual(['2.48M', '+0.00014M', '−0.52M', '1.96014M']);
  expect(s.bars[1]!.h).toBeGreaterThanOrEqual(4);
  expectClear(s);
});

test('screenshot: waterfall light', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await noError(page);
  await expect(picture).toHaveScreenshot('waterfall-light.png');
});

test('screenshot: waterfall dark', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await noError(page);
  await expect(picture).toHaveScreenshot('waterfall-dark.png');
});

test('screenshot: waterfall on Midnight with the light surface', async ({ mount, page }) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('waterfall-midnight.png');
});

test('screenshot: waterfall below zero', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        start: { label: 'Cash', value: 50 },
        unit: '$',
        better: 'up',
        steps: [
          { label: 'Rent', change: -80 },
          { label: 'Sale', change: 20 },
          { label: 'Tax', change: -15 },
        ],
      },
    ),
  );
  await expect(picture).toHaveScreenshot('waterfall-below-zero.png');
});

const CHANGES = [-520, -610, 140, -390, 200, -150, -80, 90];
// Real words by length: the longest word decides what a slot takes, so every name here is one word of this many letters.
const WORDS: Record<number, string[]> = {
  6: [
    'Refund',
    'Rebate',
    'Orders',
    'Prices',
    'Margin',
    'Return',
    'Budget',
    'Review',
    'Signup',
    'Equity',
  ],
  8: [
    'Checkout',
    'December',
    'Discount',
    'Licences',
    'Training',
    'Overtime',
    'Campaign',
    'Revenue',
    'Shipping',
    'Payments',
  ],
  9: [
    'Marketing',
    'Equipment',
    'Insurance',
    'Packaging',
    'Logistics',
    'Utilities',
    'Subsidies',
    'Warranties',
    'Chargebak',
    'Telephony',
  ],
  12: [
    'Subscription',
    'Distribution',
    'Depreciation',
    'Transactions',
    'Registration',
    'Acquisitions',
    'Consultation',
    'Fulfillments',
    'Integrations',
    'Reconcilings',
  ],
};
const wordsChain = (steps: number, len: number) => {
  const list = WORDS[len]!.map((w) => w.slice(0, len));
  return {
    start: { label: list[0]!, value: 2480 },
    steps: CHANGES.slice(0, steps).map((change, i) => ({ label: list[i + 1]!, change })),
    end: { label: list[9]! },
    unit: 'ms',
  };
};

const named = (list: string[]) => ({
  start: { label: list[0]!, value: 2480 },
  steps: CHANGES.map((change, i) => ({ label: list[i + 1]!, change })),
  end: { label: list[9]! },
});

// The most steps with no word cut and nothing refused, measured with real words (the longest word decides), and the words
// the next step is refused in. Names are never cut inside a word of letters.
for (const [slot, len, most] of [
  ['image', 6, 8],
  ['image', 12, 8],
  ['image-points', 6, 7],
  ['image-points', 8, 5],
  ['image-points', 9, 5],
  ['image-points', 12, 4],
  ['image-right', 6, 6],
  ['image-right', 8, 4],
  ['image-right', 9, 4],
  ['image-right', 12, 3],
  ['column', 6, 6],
  ['column', 8, 4],
  ['column', 9, 4],
  ['column', 12, 3],
] as const)
  test(`waterfall at ${slot} with words of ${len} letters is drawn clear with ${most} steps${most < 8 ? ' and refused with one more' : ''}`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(KIND, { slot }, wordsChain(most, len)),
    );

    await noError(page);
    const s = await seen(picture);
    expect(s.values).toHaveLength(most + 2);
    s.names.forEach((n) =>
      n.lines.forEach((l) => expect(WORDS[len]!.map((w) => w.slice(0, len))).toContain(l)),
    );
    expectClear(s);
  });

for (const [slot, len, most] of [
  ['image-points', 8, 5],
  ['image-right', 8, 4],
  ['column', 12, 3],
] as const)
  test(`waterfall at ${slot} with words of ${len} letters and ${most + 1} steps is refused, naming the word and what helps`, async ({
    mount,
    page,
  }) => {
    await drawFile(mount, page, app, fileFor(KIND, { slot }, wordsChain(most + 1, len)));

    expect(await refusal(page)).toMatch(
      new RegExp(
        `^Rendering failed: The waterfall doesn't fit this slot: the word "\\w+" is wider than its column\\. Use fewer steps \\(${most} or fewer here\\), a shorter word or a wider slot\\.$`,
      ),
    );
  });

test('waterfall refuses a number with no room in words that advise a shorter unit or fewer steps', async ({
  mount,
  page,
}) => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { slot: 'image-right' },
      {
        start: { label: 'S', value: 2480 },
        steps: [-300, -200, -150, -100, -250, -180, -40].map((change, i) => ({
          label: names[i]!,
          change,
        })),
        end: { label: 'E' },
        unit: 'visits',
      },
    ),
  );

  expect(await refusal(page)).toBe(
    `Rendering failed: The waterfall doesn't fit this slot: the number "1,260 visits" has no room. Use a shorter unit or fewer steps, or put it in a wider slot.`,
  );
});

// The longest names the kind allows, ten columns at the image slot: German compounds, Thai and Japanese fit, wide capitals do not.
const long = (name: (i: number) => string) => ({
  start: { label: name(0), value: 1234.5 },
  steps: CHANGES.map((change, i) => ({ label: name(i + 1), change })),
  end: { label: name(9) },
});
for (const [what, name, drawn] of [
  ['German compounds', (i: number) => `Rindfleischetikett${i}x`, false],
  ['Thai', (i: number) => `สวัสดีครับยินดีต้อนรับ${i}`, true],
  ['Japanese', (i: number) => `東京都渋谷区神宮前${i}`, true],
  ['wide capitals', (i: number) => `${'W'.repeat(19)}${i}`, false],
] as const)
  test(`waterfall with ${what} for names at the image slot is ${drawn ? 'drawn clear' : 'refused in words'}`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, {}, long(name)));

    if (drawn) {
      await noError(page);
      const s = await seen(picture);
      s.names.forEach((n) => expect(n.lines.length).toBeLessThanOrEqual(2));
      expectClear(s);
    } else
      expect(await refusal(page)).toContain(
        `the word "${name(0)}" is wider than its column. Use fewer steps`,
      );
  });

test('waterfall wraps a name of two words over two lines when the column is narrow', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { slot: 'image-points' },
      {
        ...wordsChain(5, 8),
        start: { label: 'Start of year', value: 2480 },
        end: { label: 'End of year' },
      },
    ),
  );

  const s = await seen(picture);
  expect(s.names.some((n) => n.lines.length === 2)).toBe(true);
  expectClear(s);
});

test('screenshot: waterfall fullest at image-points', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-points' }, wordsChain(5, 8)),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('waterfall-full-points.png');
});

test('screenshot: waterfall fullest at column', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, wordsChain(4, 8)),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('waterfall-full-column.png');
});

const mini = (steps: { label: string; change: number }[], start = 100, better = 'down') => ({
  start: { label: 'Start', value: start },
  steps,
  end: { label: 'End' },
  better,
  unit: 'ms',
});

test("waterfall draws a good change in the palette's good colour and a bad one in its bad colour", async ({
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
      mini([
        { label: 'Faster', change: -30 },
        { label: 'Slower', change: 10 },
      ]),
    ),
  );

  await noError(page);
  const s = await seen(picture);
  const tokens = await picture.evaluate((el) => ({
    good: getComputedStyle(el).getPropertyValue('--sw-good').trim().toLowerCase(),
    bad: getComputedStyle(el).getPropertyValue('--sw-bad').trim().toLowerCase(),
  }));
  expect(s.bars[1]!.fill.toLowerCase()).toBe(tokens.good);
  expect(s.bars[2]!.fill.toLowerCase()).toBe(tokens.bad);
});

test('waterfall puts the label of a rise above its column and of a fall below it', async ({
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
      mini([
        { label: 'Faster', change: -30 },
        { label: 'Slower', change: 10 },
      ]),
    ),
  );

  const s = await seen(picture);
  expect(s.values[1]!.y).toBeGreaterThanOrEqual(s.bars[1]!.y + s.bars[1]!.h);
  expect(s.values[2]!.y + s.values[2]!.h).toBeLessThanOrEqual(s.bars[2]!.y);
});

test('waterfall stands the start and the end column on zero when the chain goes below zero, on one scale', async ({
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
        ...mini(
          [
            { label: 'Rent', change: -80 },
            { label: 'Sale', change: 20 },
            { label: 'Tax', change: -15 },
          ],
          50,
        ),
        unit: '$',
      },
    ),
  );

  await noError(page);
  const s = await seen(picture);
  const start = s.bars[0]!;
  const end = s.bars[4]!;
  expect(start.y + start.h).toBeCloseTo(s.base, 0);
  expect(end.y).toBeCloseTo(s.base, 0);
  expect(end.h / 25).toBeCloseTo(start.h / 50, 0);
});

test("waterfall on Midnight with the light surface draws the end column in the palette's own accent", async ({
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
  const s = await seen(picture);
  expect(s.bars.at(-1)!.fill.toLowerCase()).toBe(midnight.tokens.accent.toLowerCase());
});

test('waterfall keeps 20 px between value labels and between names that stand next to each other, with eight steps in column', async ({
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
      named(['Go', 'Img', 'Js', 'Css', 'Fnt', 'Api', 'Db', 'Seo', 'Web', 'End']),
    ),
  );

  await noError(page);
  const s = await seen(picture);
  for (const list of [s.values, s.names])
    list.forEach((a, i) =>
      list.slice(i + 1).forEach((b) => {
        const sameLine = a.y < b.y + b.h && b.y < a.y + a.h;
        if (sameLine)
          expect(Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)).toBeGreaterThanOrEqual(20);
      }),
    );
});

test('waterfall refuses a name that needs more than two lines, naming it', async ({
  mount,
  page,
}) => {
  const label = 'WWWW WWWW WWWW WWWW';
  await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, { ...wordsChain(4, 6), start: { label, value: 2480 } }),
  );

  expect(await refusal(page)).toBe(
    `Rendering failed: The waterfall doesn't fit this slot: the name "${label}" needs more than two lines. Use fewer steps, a shorter name or a wider slot.`,
  );
});

// The sizes the picture writes its names and numbers at (SW-1659).
const sizesOf = (picture: Awaited<ReturnType<typeof drawFile>>) =>
  picture.evaluate((el) => ({
    name: Math.max(
      ...Array.from(el.querySelectorAll('[data-name]')).map((e) =>
        parseFloat(getComputedStyle(e).fontSize),
      ),
    ),
    value: Math.max(
      ...Array.from(el.querySelectorAll('[data-value]')).map((e) =>
        parseFloat(getComputedStyle(e).fontSize),
      ),
    ),
  }));

test('waterfall at the image slot writes its names and numbers at the larger sizes', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  expect(await sizesOf(picture)).toEqual({ name: 28, value: 30 });
  expectClear(await seen(picture));
});

test('waterfall at the tightest column slot still writes at 20 and 22', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'column' }, wordsChain(3, 12)),
  );

  await noError(page);
  expect(await sizesOf(picture)).toEqual({ name: 20, value: 22 });
  expectClear(await seen(picture));
});
