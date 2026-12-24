import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import type { TraceData } from './trace/types';

const ROUTE = '/render/picture#token=api-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

// The guide's own sample, so the guide cannot drift from what is drawn.
interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync('../contracts/pictures/trace.md', 'utf8');
const sample = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
  slot: string;
  data: TraceData;
};

const fileOf = (overrides: Record<string, unknown> = {}, data: Partial<TraceData> = {}) => ({
  name: 'picture.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      ...sample,
      look: sampleDeck.look,
      ...overrides,
      data: { ...sample.data, ...data },
    }),
  ),
});

const midnightLook = () => ({
  ...sampleDeck.look,
  palette: {
    ...sampleDeck.look.palette,
    tokens: palettes.palettes.find((p) => p.name === 'midnight')!.tokens,
  },
});

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-file').setInputFiles(file);
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}

const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);

// A picture that must be drawn: a screenshot of a refusal would pass as a picture.
async function drawn(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  const picture = await draw(mount, page, file);
  await noError(page);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
  return picture;
}

const distance = (a: string, b: string) => {
  const [p, q] = [a, b].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return Math.hypot(p![0]! - q![0]!, p![1]! - q![1]!, p![2]! - q![2]!);
};

const WIDE = 'W'.repeat(32);
const span = (
  name: string,
  start: number,
  duration: number,
  extra: Record<string, unknown> = {},
) => ({
  name,
  start,
  duration,
  ...extra,
});
// 14 spans four levels deep, and a comparison.
const fourteen = (): Partial<TraceData> => ({
  unit: 'ms',
  spans: [
    span('GET /stays/lisbon', 0, 930),
    span('Authenticate', 4, 40, { parent: 'GET /stays/lisbon' }),
    span('GetStay', 50, 860, { parent: 'GET /stays/lisbon' }),
    span('GetInventory', 56, 74, { parent: 'GetStay' }),
    span('Read rooms', 60, 30, { parent: 'GetInventory' }),
    span('Read prices', 92, 36, { parent: 'GetInventory', kind: 'error' }),
    span('GetRates', 130, 770, { parent: 'GetStay' }),
    span('GET rate:alfama', 134, 6, { parent: 'GetRates' }),
    span('POST /price', 150, 702, { parent: 'GetRates', kind: 'slow' }),
    span('Sign the request', 152, 20, { parent: 'POST /price' }),
    span('Wait for the supplier', 176, 660, { parent: 'POST /price', kind: 'slow' }),
    span('SET rate:alfama', 860, 8, { parent: 'GetRates' }),
    span('Render card', 902, 8, { parent: 'GetStay' }),
    span('Send the page', 912, 14, { parent: 'GET /stays/lisbon' }),
  ],
  compare: { label: 'Last week', total: 640 },
});

const lengths = (picture: ReturnType<Page['getByTestId']>) =>
  picture.locator('[data-length]').allInnerTexts();

test('trace picture draws the guide sample with every name and length as given', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  await noError(page);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
  await expect(picture.getByRole('figure')).toHaveAccessibleName('Trace of 8 spans');
  expect(await picture.locator('[data-name]').allInnerTexts()).toEqual([
    ...sample.data.spans.map((s) => s.name),
    'Last week',
  ]);
  expect(await lengths(picture)).toEqual([
    '930 ms',
    '890 ms',
    '74 ms',
    '858 ms',
    '6 ms',
    '802 ms',
    '8 ms',
    '8 ms',
    '640 ms',
  ]);
  const words = picture.locator('figcaption');
  await expect(words).toContainText(
    'Span 6: POST /price, kind slow, starts at 58 ms, lasts 802 ms, parent GetRates.',
  );
  await expect(words).toContainText(
    'Comparison: Last week took 640 ms in total; this trace ends at 930 ms.',
  );
});

test('trace picture puts each bar where its start and duration are on the axis, the tiny one at a visible minimum', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  const read = await picture.evaluate((root) => {
    const here = root.getBoundingClientRect().left;
    const ticks = [...root.querySelectorAll('[data-tick]')].map(
      (t) => t.getBoundingClientRect().left + 1 - here,
    );
    const labels = [...root.querySelectorAll('[data-tick-label]')].map((t) => t.textContent!);
    return {
      ticks,
      labels,
      bars: [...root.querySelectorAll('[data-bar]')].map((b) => {
        const r = b.getBoundingClientRect();
        return { left: r.left - here, width: r.width };
      }),
    };
  });
  const hi = Number(read.labels.at(-1)!.replace(/[^0-9.]/g, ''));
  expect(hi).toBe(1000);
  expect(read.labels).toEqual(['0', '200 ms', '400 ms', '600 ms', '800 ms', '1,000 ms']);
  const x = (value: number) =>
    read.ticks[0]! + (value / hi) * (read.ticks.at(-1)! - read.ticks[0]!);
  for (const [i, s] of sample.data.spans.entries()) {
    expect(read.bars[i]!.left, `${s.name} left`).toBeCloseTo(x(s.start), 0);
    if (s.duration >= 30)
      expect(read.bars[i]!.width, `${s.name} width`).toBeCloseTo(x(s.duration) - x(0), 0);
  }
  // 6 ms is 5 px on this axis: it is drawn at 8 px, and still says 6 ms.
  expect(read.bars[4]!.width).toBe(8);
  expect(await lengths(picture)).toContain('6 ms');
  expect(read.bars[8]!.width).toBeCloseTo(x(640) - x(0), 0);
});

for (const [unit, duration, written] of [
  ['ms', 0, '0 ms'],
  ['ms', 0.4, '0.4 ms'],
  ['ms', 1234.5, '1,234.5 ms'],
  ['s', 12, '12 s'],
] as const) {
  test(`trace picture writes a duration of ${duration} ${unit} as ${written}, drawn with a visible bar`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(
      mount,
      page,
      fileOf(
        {},
        {
          unit,
          spans: [span('Whole', 0, 1500), span('Part', 100, duration, { parent: 'Whole' })],
          compare: undefined,
        },
      ),
    );

    await noError(page);
    expect(await lengths(picture)).toEqual([`1,500 ${unit}`, written]);
    expect((await picture.locator('[data-bar="1"]').boundingBox())!.width).toBeGreaterThanOrEqual(
      8,
    );
  });
}

test('trace picture writes the word slow or error beside a name as well as colouring its bar', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, fourteen()));

  await noError(page);
  const flags = await picture
    .locator('[data-flag]')
    .evaluateAll((els) =>
      els.map((el) => ({ flag: el.getAttribute('data-flag'), text: el.textContent })),
    );
  expect(flags).toEqual([
    { flag: 'error', text: 'error' },
    { flag: 'slow', text: 'slow' },
    { flag: 'slow', text: 'slow' },
  ]);
});

for (const palette of palettes.palettes) {
  test(`trace picture draws slow in the warn colour and error in the bad colour of the ${palette.name} palette, in the bars and in the words`, async ({
    mount,
    page,
  }) => {
    const look = {
      ...sampleDeck.look,
      palette: { ...sampleDeck.look.palette, tokens: palette.tokens },
    };
    const picture = await drawn(mount, page, fileOf({ look }, fourteen()));

    const read = await picture.evaluate((root) => {
      const context = document.createElement('canvas').getContext('2d', {
        willReadFrequently: true,
      })!;
      const hex = (colour: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
      };
      const style = getComputedStyle(root);
      const token = (name: string) => hex(style.getPropertyValue(`--sw-${name}`).trim());
      const fill = (i: number) =>
        hex(getComputedStyle(root.querySelector(`[data-bar="${i}"]`)!).backgroundColor);
      const pill = (word: string) => {
        const el = root.querySelector(`[data-flag="${word}"]`)!;
        return hex(getComputedStyle(el).borderTopColor);
      };
      return {
        accent: token('accent'),
        warn: token('warn'),
        bad: token('bad'),
        muted: token('muted'),
        error: fill(5),
        slow: fill(8),
        parent: fill(2),
        leaf: fill(7),
        pills: { slow: pill('slow'), error: pill('error') },
      };
    });
    const nearest = (colour: string) =>
      (['accent', 'warn', 'bad', 'muted'] as const).reduce((best, name) =>
        distance(colour, read[name]) < distance(colour, read[best]) ? name : best,
      );
    expect(nearest(read.error), 'error bar').toBe('bad');
    expect(nearest(read.slow), 'slow bar').toBe('warn');
    expect(nearest(read.leaf), 'bar of a span without children').toBe('accent');
    expect(nearest(read.pills.error), 'error word').toBe('bad');
    expect(nearest(read.pills.slow), 'slow word').toBe('warn');
    expect(new Set([read.error, read.slow, read.parent, read.leaf]).size).toBe(4);
  });
}

test('trace picture indents a span under its parent, level by level', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}, fourteen()));

  const xs = await picture
    .locator('[data-name]')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
  const depth = [0, 1, 1, 2, 3, 3, 2, 3, 3, 4, 4, 3, 2, 1];
  for (const [i, d] of depth.entries())
    for (const [j, e] of depth.entries())
      if (d < e) expect(xs[i]!, `${i} before ${j}`).toBeLessThan(xs[j]!);
  expect(xs[1]).toBe(xs[2]);
});

test('trace picture draws a child that ends after its parent as given', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        spans: [span('Parent', 0, 100), span('Child', 50, 200, { parent: 'Parent' })],
        compare: undefined,
      },
    ),
  );

  await noError(page);
  const [parent, child] = [
    await picture.locator('[data-bar="0"]').boundingBox(),
    await picture.locator('[data-bar="1"]').boundingBox(),
  ];
  expect(child!.x + child!.width).toBeGreaterThan(parent!.x + parent!.width + 50);
});

async function shapesOf(picture: ReturnType<Page['getByTestId']>) {
  return picture.evaluate((root) => {
    const here = root.getBoundingClientRect();
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - here.left, y: r.top - here.top, w: r.width, h: r.height };
    };
    const textRect = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      return { x: r.left - here.left, y: r.top - here.top, w: r.width, h: r.height };
    };
    return {
      texts: [
        ...root.querySelectorAll('[data-name],[data-length],[data-flag],[data-tick-label]'),
      ].map((el) => ({
        what: el.textContent!,
        inside:
          el.hasAttribute('data-length') && el.parentElement!.querySelector('[data-bar]') !== null
            ? rect(el.parentElement!.querySelector('[data-bar]')!)
            : undefined,
        ...textRect(el),
      })),
      bars: [...root.querySelectorAll('[data-bar]')].map(rect),
      size: { w: here.width, h: here.height },
    };
  });
}
type Box = { x: number; y: number; w: number; h: number };
const touches = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (a: Box, b: Box) => a.x >= b.x - 0.5 && a.x + a.w <= b.x + b.w + 0.5;

async function expectClear(picture: ReturnType<Page['getByTestId']>) {
  const { texts, bars, size } = await shapesOf(picture);
  for (const [i, t] of texts.entries()) {
    expect(t.x, t.what).toBeGreaterThanOrEqual(0);
    expect(t.x + t.w, t.what).toBeLessThanOrEqual(size.w);
    expect(t.y + t.h, t.what).toBeLessThanOrEqual(size.h);
    // A text is either wholly inside its own bar or wholly clear of every bar.
    if (t.inside !== undefined && within(t, t.inside)) continue;
    for (const bar of bars) expect(touches(t, bar), `${t.what} touches a bar`).toBe(false);
    for (const other of texts.slice(i + 1))
      expect(touches(t, other), `${t.what} over ${other.what}`).toBe(false);
  }
}

for (const [name, data] of [
  ['the sample', {}],
  ['14 spans and a comparison', fourteen()],
  [
    'a name of 32 wide letters four levels in',
    {
      spans: [
        span('A', 0, 100),
        span('B', 0, 90, { parent: 'A' }),
        span('C', 0, 80, { parent: 'B' }),
        span('D', 0, 70, { parent: 'C' }),
        span(WIDE, 10, 40, { parent: 'D' }),
      ],
      compare: undefined,
    },
  ],
  [
    'the tiny span at the very end and a span of 0',
    {
      spans: [
        span('Long', 0, 1000),
        span('Tiny', 1000, 0.4, { parent: 'Long' }),
        span('Zero', 0, 0, { parent: 'Long' }),
      ],
      compare: undefined,
    },
  ],
] as [string, Partial<TraceData>][]) {
  test(`trace picture draws ${name} with no text on a bar's edge, on a mark or on other text`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({}, data));

    await noError(page);
    await expectClear(picture);
  });
}

const widest = () => ({
  spans: [
    span('A', 0, 100),
    span('B', 0, 90, { parent: 'A' }),
    span('C', 0, 80, { parent: 'B' }),
    span('D', 0, 70, { parent: 'C' }),
    span(WIDE, 10, 40, { parent: 'D' }),
  ],
  compare: undefined,
});
const tooWide = (px: number) =>
  `Rendering failed: data.spans[4].name: "${WIDE}" with its indent is too wide for this picture: it needs 753 px of the ${px} px and the bars need the rest. Shorten the name, use fewer levels of parents, or use a wider slot`;

test('trace picture draws a name of 32 wide letters four levels in at the image slot', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, widest()));

  await noError(page);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
});

for (const [slot, px] of [
  ['image-points', 936],
  ['image-right', 856],
  ['column', 820],
] as const) {
  test(`trace picture refuses a name of 32 wide letters four levels in at the ${slot} slot, in words`, async ({
    mount,
    page,
  }) => {
    await draw(mount, page, fileOf({ slot }, widest()));

    await expect(page.getByTestId('picture-page')).toHaveAttribute('data-error', tooWide(px));
  });
}

// 14 spans four levels deep and a comparison: drawn in every slot, as measured.
for (const slot of ['image-points', 'image-right', 'column'] as const) {
  test(`trace picture draws 14 spans and a comparison in ${slot} with every text clear`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({ slot }, fourteen()));

    await noError(page);
    await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
    expect(await lengths(picture)).toHaveLength(15);
    await expectClear(picture);
  });
}

for (const palette of palettes.palettes) {
  for (const surface of ['light', 'dark'] as const) {
    test(`trace picture's text reads at 4.5:1 and its bars at 1.5:1 on the ${palette.name} palette, ${surface} surface`, async ({
      mount,
      page,
    }) => {
      const look = {
        ...sampleDeck.look,
        palette: { ...sampleDeck.look.palette, tokens: palette.tokens },
      };
      const picture = await draw(mount, page, fileOf({ look, surface }, fourteen()));

      await noError(page);
      const read = await picture.evaluate((root) => {
        const context = document
          .createElement('canvas')
          .getContext('2d', { willReadFrequently: true })!;
        const hex = (colour: string) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
        };
        const ground = hex(getComputedStyle(root).backgroundColor);
        const pairs: { what: string; fore: string; back: string; needed: number }[] = [];
        for (const row of root.querySelectorAll('[data-row]')) {
          const bar = row.querySelector('[data-bar]')!;
          const compare = row.hasAttribute('data-compare');
          const barFill = compare ? ground : hex(getComputedStyle(bar).backgroundColor);
          if (!compare)
            pairs.push({
              what: `bar ${bar.getAttribute('data-bar')}`,
              fore: barFill,
              back: ground,
              needed: 1.5,
            });
          const length = row.querySelector('[data-length]')!;
          const barBox = bar.getBoundingClientRect();
          const box = length.getBoundingClientRect();
          const inside = box.left >= barBox.left && box.right <= barBox.right;
          // A bar with room for its length (and 20 px of air) carries it inside, whatever the palette.
          if (!compare && barBox.width >= box.width + 22 && !inside)
            pairs.push({
              what: `length "${length.textContent}" beside a long bar`,
              fore: '#000000',
              back: '#000000',
              needed: 99,
            });
          pairs.push({
            what: `length "${length.textContent}"`,
            fore: hex(getComputedStyle(length).color),
            back: inside ? barFill : ground,
            needed: 4.5,
          });
          pairs.push({
            what: `name "${row.querySelector('[data-name]')!.textContent}"`,
            fore: hex(getComputedStyle(row.querySelector('[data-name]')!).color),
            back: ground,
            needed: 4.5,
          });
          const flag = row.querySelector('[data-flag]');
          if (flag)
            pairs.push({
              what: `flag ${flag.textContent}`,
              fore: hex(getComputedStyle(flag).color),
              back: hex(getComputedStyle(flag).backgroundColor),
              needed: 4.5,
            });
        }
        for (const t of root.querySelectorAll('[data-tick-label]'))
          pairs.push({
            what: `tick ${t.textContent}`,
            fore: hex(getComputedStyle(t).color),
            back: ground,
            needed: 4.5,
          });
        return pairs;
      });
      const luminance = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map((i) => {
          const v = parseInt(hex.slice(i, i + 2), 16) / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const ratio = (a: string, b: string) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (hi! + 0.05) / (lo! + 0.05);
      };
      expect(read.length).toBeGreaterThan(40);
      for (const p of read)
        expect(ratio(p.fore, p.back), `${p.what} on ${p.back}`).toBeGreaterThanOrEqual(p.needed);
    });
  }
}

const lastTick = (): Partial<TraceData> => ({
  unit: 'ms',
  spans: [
    span('GET /stays/lisbon', 0, 930),
    span('GetStay', 18, 890, { parent: 'GET /stays/lisbon' }),
    span('POST /price', 58, 802, { parent: 'GetStay', kind: 'slow' }),
  ],
  compare: { label: 'Last week', total: 1000 },
});
for (const slot of ['image', 'image-points', 'image-right', 'column'] as const) {
  test(`trace picture in ${slot} writes the length of a comparison that ends on the last tick beside its bar, inside the picture`, async ({
    mount,
    page,
  }) => {
    const picture = await drawn(mount, page, fileOf({ slot }, lastTick()));

    await expectClear(picture);
    const [root, length, bar] = [
      await picture.boundingBox(),
      await picture.locator('[data-row="3"] [data-length]').boundingBox(),
      await picture.locator('[data-row="3"] [data-bar]').boundingBox(),
    ];
    expect(await picture.locator('[data-row="3"] [data-length]').innerText()).toBe('1,000 ms');
    expect(length!.x).toBeGreaterThanOrEqual(bar!.x + bar!.width);
    expect(length!.x + length!.width).toBeLessThanOrEqual(root!.x + root!.width);
  });
}

test('trace picture draws a parent of the full length on Midnight with the light surface, its length in the bar or beside it, never on the edge', async ({
  mount,
  page,
}) => {
  const data = {
    spans: [span('Root', 0, 1000), span('Load', 20, 400, { parent: 'Root' })],
    compare: undefined,
  };
  const picture = await drawn(mount, page, fileOf({ look: midnightLook() }, data));

  await expectClear(picture);
  expect(await lengths(picture)).toEqual(['1,000 ms', '400 ms']);
});

test('trace picture refuses a comparison label that is too wide at the label itself, and quotes it', async ({
  mount,
  page,
}) => {
  const label = 'W'.repeat(24);
  await draw(
    mount,
    page,
    fileOf(
      { slot: 'column' },
      {
        spans: [span('Root', 0, 100), span('Load', 10, 50, { parent: 'Root' })],
        compare: { label, total: 90 },
      },
    ),
  );

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    new RegExp(
      `^Rendering failed: data\\.compare\\.label: "${label}" is too wide for this picture: it needs \\d+ px of the 820 px`,
    ),
  );
});

test('trace picture with few spans in the column gives the rows room and centres the block in the slot', async ({
  mount,
  page,
}) => {
  const data = { spans: fourteen().spans!.slice(0, 5), compare: undefined };
  const picture = await drawn(mount, page, fileOf({ slot: 'column' }, data));

  const [root, first, last] = [
    await picture.boundingBox(),
    await picture.locator('[data-tick-label="0"]').boundingBox(),
    await picture.locator('[data-row="4"] [data-bar]').boundingBox(),
  ];
  const above = first!.y - root!.y;
  const below = root!.y + root!.height - (last!.y + last!.height);
  // 5 rows of 64 px in 620: the room above the axis and below the last row is about the same, and neither is empty.
  expect(Math.abs(above - below)).toBeLessThan(26);
  expect(above).toBeGreaterThan(40);
});

test('screenshot: trace picture on a light slide', async ({ mount, page }) => {
  await expect(await drawn(mount, page, fileOf())).toHaveScreenshot('trace-light.png');
});
test('screenshot: trace picture on a dark slide', async ({ mount, page }) => {
  await expect(await drawn(mount, page, fileOf({ surface: 'dark' }))).toHaveScreenshot(
    'trace-dark.png',
  );
});
test('screenshot: trace picture on the Midnight palette with the light surface', async ({
  mount,
  page,
}) => {
  await expect(await drawn(mount, page, fileOf({ look: midnightLook() }))).toHaveScreenshot(
    'trace-midnight.png',
  );
});
test('screenshot: trace picture with 14 spans and a comparison', async ({ mount, page }) => {
  await expect(await drawn(mount, page, fileOf({}, fourteen()))).toHaveScreenshot(
    'trace-fourteen.png',
  );
});
test('screenshot: trace picture with a span of 0 and a very short one', async ({ mount, page }) => {
  const data = {
    spans: [
      span('Request', 0, 1234.5),
      span('Start', 0, 0, { parent: 'Request' }),
      span('Blink', 600, 0.4, { parent: 'Request' }),
      span('Work', 20, 900, { parent: 'Request' }),
    ],
    compare: undefined,
  };
  await expect(await drawn(mount, page, fileOf({}, data))).toHaveScreenshot('trace-zero.png');
});
test('screenshot: trace picture in the slot beside the points', async ({ mount, page }) => {
  const data = {
    spans: fourteen().spans!.slice(0, 7),
    compare: { label: 'Last week', total: 640 },
  };
  await expect(await drawn(mount, page, fileOf({ slot: 'image-points' }, data))).toHaveScreenshot(
    'trace-points.png',
  );
});
test('screenshot: trace picture in the column', async ({ mount, page }) => {
  const data = {
    spans: fourteen().spans!.slice(0, 5),
    compare: { label: 'Last week', total: 640 },
  };
  await expect(await drawn(mount, page, fileOf({ slot: 'column' }, data))).toHaveScreenshot(
    'trace-column.png',
  );
});
test('screenshot: trace picture with a comparison that is the longest bar', async ({
  mount,
  page,
}) => {
  await expect(await drawn(mount, page, fileOf({}, lastTick()))).toHaveScreenshot(
    'trace-compare.png',
  );
});
