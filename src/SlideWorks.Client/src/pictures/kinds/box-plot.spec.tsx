import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright/test';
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
  sampleOf,
} from './changeSpec';

const app = <AppRoutes />;
const KIND = 'box-plot';
const SLOTS = Object.keys(SLOT_SIZE) as (keyof typeof SLOT_SIZE)[];

type Row = Record<'label', string> &
  Record<'n' | 'p5' | 'p25' | 'p50' | 'p75' | 'p95', number> & { highlight?: boolean };
const sampleRows = sampleOf(KIND).data.rows as Row[];
const plainRows = sampleRows.map((r) => ({ ...r, highlight: false }));
const eight: Row[] = [
  'Northwind coastal freight 28',
  'Accommodation listings teams',
  'Customer support tools group',
  'Data platform and reporting',
  'Payments and wallet services',
  'Search ranking and discovery',
  'Mobile application releases',
  'Pricing and promotions teams',
].map((label, i) => ({ ...sampleRows[i % sampleRows.length]!, label, highlight: i === 3 }));

const texts = async (picture: Locator) => (await boxesOf(picture)).map((b) => b.text);

// No two drawn texts touch, and every one is inside the picture.
async function expectClear(picture: Locator, least: number) {
  const boxes = await boxesOf(picture);
  expect(boxes.length).toBeGreaterThanOrEqual(least);
  const frame = (await picture.boundingBox())!;
  for (const [i, a] of boxes.entries()) {
    expect(a.x, a.text).toBeGreaterThanOrEqual(frame.x);
    expect(a.x + a.w, a.text).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
    expect(a.y, a.text).toBeGreaterThanOrEqual(frame.y);
    expect(a.y + a.h, a.text).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
  }
}

test('box plot draws every name, count, typical value and the comparison', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const drawn = await texts(picture);
  for (const text of [
    'Search',
    'Payments',
    'Checkout',
    'Mobile app',
    'Pricing',
    '4,210 builds',
    '870 builds',
    '6 min',
    '10 min',
    '9 min',
    '19 min',
    '5 min',
    'Typical',
    'Target 10',
  ])
    expect(drawn).toContain(text);
});

test('box plot puts the line ends, box sides and typical mark at their values on one scale', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await noError(page);

  // The scale is read off the axis: where the first and the last tick stand, and what they say.
  const ticks = await picture
    .locator('[data-tick]')
    .evaluateAll((nodes) =>
      nodes.map((n) => ({ x: Number(n.getAttribute('x')), value: parseFloat(n.textContent!) })),
    );
  expect(ticks.length).toBeGreaterThan(2);
  expect(ticks[0]!.value).toBe(0);
  const [first, second] = ticks as [(typeof ticks)[number], (typeof ticks)[number]];
  const step = (second.x - first.x) / second.value;
  const xOf = (value: number) => first.x + value * step;

  const number = async (selector: string, attribute: string) =>
    Number(await picture.locator(selector).first().getAttribute(attribute));
  expect(sampleRows).toHaveLength(5);
  for (const [i, r] of sampleRows.entries()) {
    expect(await number(`[data-line="${i}"]`, 'x1')).toBeCloseTo(xOf(r.p5), 1);
    expect(await number(`[data-line="${i}"]`, 'x2')).toBeCloseTo(xOf(r.p95), 1);
    const left = await number(`[data-box="${i}"]`, 'x');
    expect(left).toBeCloseTo(xOf(r.p25), 1);
    expect(left + (await number(`[data-box="${i}"]`, 'width'))).toBeCloseTo(xOf(r.p75), 1);
    expect(await number(`[data-mark="${i}"]`, 'x1')).toBeCloseTo(xOf(r.p50), 1);
  }
  expect(await number('[data-compare]', 'x1')).toBeCloseTo(xOf(10), 1);
});

test('box plot explains the highlighted row in words', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await noError(page);

  await expect(picture.locator('[data-words="half"]')).toHaveText('Half of builds: 11 to 34 min');
  await expect(picture.locator('[data-words="tail"]')).toHaveText('1 in 20: over 58 min');
  // The words say the slow end, so the number after its line is left out.
  await expect(picture.locator('[data-end]')).toHaveText(['14', '24', '31', '12']);
});

test('box plot explains nothing without a highlight', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows: plainRows }));
  await noError(page);

  await expect(picture.locator('[data-end]')).toHaveText(['14', '24', '31', '58', '12']);
  await expect(picture.locator('[data-words]')).toHaveCount(0);
});

test('box plot without a comparison draws no dotted line and keeps the heading', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { compare: undefined }));
  await noError(page);

  await expect(picture.locator('[data-line]')).toHaveCount(5);
  await expect(picture.locator('[data-typical-heading]')).toHaveText('Typical');
  await expect(picture.locator('[data-compare]')).toHaveCount(0);
});

for (const slot of SLOTS)
  for (const surface of ['light', 'dark'] as const)
    test(`box plot keeps every text clear of the others in ${slot} on a ${surface} slide`, async ({
      mount,
      page,
    }) => {
      const picture = await drawFile(mount, page, app, fileFor(KIND, { slot, surface }));

      await noError(page);
      await expectClear(picture, 20);
    });

test('box plot draws eight rows with long names in the image slot', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows: eight }));

  await noError(page);
  await expect(picture.locator('[data-counted-name]')).toHaveCount(8);
  await expect(picture.locator('[data-counted-name="0"]')).toHaveText(
    'Northwind coastal freight 28',
  );
  await expectClear(picture, 30);
});

const awkward: [string, Row[], Record<string, unknown>][] = [
  [
    'a comparison beyond every row',
    [sampleRows[3]!],
    { compare: { name: 'Sixteen letters!', value: 900 } },
  ],
  ['a comparison at zero', plainRows, { compare: { name: 'Sixteen letters!', value: 0 } }],
  [
    'a row a hundred times the others, negative too',
    [
      { ...sampleRows[0]!, p5: -40, p25: -20, p50: -10, p75: -4, p95: -2 },
      { ...sampleRows[3]!, p5: 500, p25: 1100, p50: 1900, p75: 3400, p95: 5800 },
    ],
    { unit: 'requests' },
  ],
];
for (const [name, rows, more] of awkward)
  for (const slot of ['image', 'column'] as const)
    test(`box plot keeps its texts clear with ${name} in ${slot}`, async ({ mount, page }) => {
      const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, { rows, ...more }));

      await noError(page);
      await expectClear(picture, 8);
    });

test('box plot still shows the mark when the five percentiles are equal', async ({
  mount,
  page,
}) => {
  const rows = sampleRows.map((r) => ({ ...r, p5: 7, p25: 7, p50: 7, p75: 7, p95: 7 }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows }));
  await noError(page);

  const marks = picture.locator('[data-mark]');
  await expect(marks).toHaveCount(5);
  // The highlighted row's mark sits on the card there, so it can't be the card's colour.
  const card = await marks.nth(0).getAttribute('stroke');
  await expect(marks.nth(3)).toHaveAttribute('stroke', card!);
  await expect(picture.locator('[data-box="3"]')).toHaveAttribute('width', '0');
});

const onASide: [string, number, number][] = [
  ['on the right side of its box', 34, 0],
  ['on the left side of its box', 11, 1],
  ['just inside its box', 399, 0],
];
for (const [where, p50, side] of onASide)
  test(`box plot shows the highlighted typical mark ${where}`, async ({ mount, page }) => {
    // The last case is on a long scale, where 1 in 400 is about a pixel.
    const values =
      p50 === 399
        ? { p5: 0, p25: 100, p50, p75: 400, p95: 1000 }
        : { p5: 5, p25: 11, p50, p75: 34, p95: 58 };
    const rows = [{ ...sampleRows[3]!, ...values }, sampleRows[0]!];
    const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows }));
    await noError(page);

    const mark = picture.locator('[data-mark="0"]');
    const box = picture.locator('[data-box="0"]');
    await expect(mark).toHaveCount(1);
    const of = async (part: Locator, name: string) => Number(await part.getAttribute(name));
    const width = await of(box, 'width');
    const fromSide =
      side === 1
        ? (await of(mark, 'x1')) - (await of(box, 'x'))
        : (await of(box, 'x')) + width - (await of(mark, 'x1'));
    const expected = p50 === 399 ? width / 300 : 0;
    expect(fromSide).toBeCloseTo(expected, 1);
    if (p50 === 399) expect(fromSide).toBeGreaterThan(0.5);
    expect(fromSide).toBeLessThan(2);

    // It reaches past the box, onto the card, in a colour that stands out from the card and from the box.
    expect((await of(mark, 'y2')) - (await of(mark, 'y1'))).toBeGreaterThan(
      await of(box, 'height'),
    );
    const card = (await picture.locator('[data-words="half"]').getAttribute('stroke'))!;
    const colour = (await mark.getAttribute('stroke'))!;
    expect(contrastRatio(colour, card)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colour, (await box.getAttribute('fill'))!)).toBeGreaterThanOrEqual(1.5);
  });

test('box plot leaves out a cap that would stand on a side of its box', async ({ mount, page }) => {
  const rows = [
    { ...sampleRows[0]!, p5: 4, p25: 4 },
    { ...sampleRows[3]!, p75: 58, p95: 58 },
    sampleRows[1]!,
  ];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows }));
  await noError(page);

  await expect(picture.locator('[data-cap="2"]')).toHaveCount(2);
  await expect(picture.locator('[data-cap="0"]')).toHaveCount(1);
  await expect(picture.locator('[data-cap="1"]')).toHaveCount(1);
  // The cap that is left is the one at the line's other end.
  const end = async (row: number, name: 'x1' | 'x2') =>
    (await picture.locator(`[data-line="${row}"]`).getAttribute(name))!;
  await expect(picture.locator('[data-cap="0"]')).toHaveAttribute('x1', await end(0, 'x2'));
  await expect(picture.locator('[data-cap="1"]')).toHaveAttribute('x1', await end(1, 'x1'));
});

test('box plot draws values that are all zero', async ({ mount, page }) => {
  const rows = sampleRows.map((r) => ({ ...r, p5: 0, p25: 0, p50: 0, p75: 0, p95: 0 }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { rows, compare: undefined }));
  await noError(page);

  const marks = picture.locator('[data-mark]');
  await expect(marks).toHaveCount(5);
  const xs = await marks.evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute('x1'))));
  for (const x of xs) expect(Number.isFinite(x)).toBe(true);
  await expectClear(picture, 15);
});

test('box plot refuses the picture when the names cannot fit', async ({ mount, page }) => {
  const rows = sampleRows.map((r) => ({ ...r, label: 'W'.repeat(28) }));
  await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { rows })).catch(
    () => undefined,
  );

  expect(await refusal(page)).toBe(
    "Rendering failed: The box plot doesn't fit this slot: shorten the row names, the unit or the name of what is counted, use fewer rows, or put it in a wider slot.",
  );
});

test('box plot says every number in words for a reader who cannot see it', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const caption = picture.locator('figcaption');
  await expect(caption).toContainText(
    'Mobile app, 1,920 builds: typical 19 min, half of builds 11 min to 34 min, 5th percentile 5 min, 95th percentile 58 min.',
  );
  for (const r of sampleRows) await expect(caption).toContainText(`${r.label}, `);
  await expect(caption).toContainText('Target: 10 min.');
});

const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
const shots: [string, string, Record<string, unknown>, Record<string, unknown>][] = [
  ['on a light slide', 'light', {}, {}],
  ['on a dark slide', 'dark', { surface: 'dark' }, {}],
  ['with eight rows', 'eight-rows', {}, { rows: eight }],
  ['in the column slot', 'column', { slot: 'column' }, {}],
  ['without a highlight', 'no-highlight', {}, { rows: plainRows }],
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
for (const [title, file, overrides, data] of shots)
  test(`screenshot: box plot ${title}`, async ({ mount, page }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, overrides, data));
    await noError(page);
    await expect(picture).toHaveScreenshot(`box-plot-${file}.png`);
  });
