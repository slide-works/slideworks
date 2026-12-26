import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { boxesOf, drawFile, fileFor, noError, overlap, sampleOf, SLOT_SIZE } from './changeSpec';
import type { ScatterData } from './scatter';

const app = <AppRoutes />;
const KIND = 'scatter';
const sample = () => sampleOf(KIND).data as unknown as ScatterData;
const SHAPES = ['circle', 'square', 'triangle'];
const DRAWN_AS = { circle: 'circle', square: 'rect', triangle: 'path' } as Record<string, string>;

// Made-up merge requests, the same on every run: more small than large, hours that grow with size, and some noise.
const spread = (count: number, seed = 7): [number, number][] => {
  let state = seed;
  const next = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296;
  return Array.from({ length: count }, () => {
    const x = Math.round(20 + 1130 * next() ** 1.7);
    const y = 5 + x * 0.034 + (next() + next() + next() - 1.5) * (6 + x * 0.012);
    return [x, Math.round(Math.max(1, y) * 10) / 10];
  });
};

// Five names where they crowd each other: the four corners and the middle of a plot of 0 to 100.
const fiveNames = {
  groups: [
    {
      name: 'Web',
      dots: [
        [0, 0],
        [100, 0],
        [0, 100],
        [100, 100],
        [50, 50],
      ],
    },
  ],
  names: ['Offline mode', 'Search rewrite', 'New checkout', 'Dark theme', 'Sign-in page'].map(
    (label, i) => ({ group: 'Web', dot: i + 1, label }),
  ),
};

const marksOf = (root: ReturnType<Page['getByTestId']>) =>
  root.locator('[data-dot]').evaluateAll((nodes) =>
    nodes.map((n) => {
      const at = (n as SVGGElement).transform.baseVal.consolidate()!.matrix;
      return {
        group: Number(n.getAttribute('data-group')),
        dot: Number(n.getAttribute('data-dot')),
        shape: n.getAttribute('data-shape')!,
        element: n.firstElementChild!.tagName,
        x: at.e,
        y: at.f,
      };
    }),
  );

// The value-to-pixel line of an axis, read from the first and last tick as they are written.
const axisOf = async (root: ReturnType<Page['getByTestId']>, axis: 'x' | 'y') => {
  const ticks = await root.locator(`[data-tick="${axis}"]`).evaluateAll(
    (nodes, along) =>
      nodes.map((n) => ({
        // A tick is written 800, or 1.2K.
        value:
          parseFloat(n.textContent!.replace(/,/g, '').replace('−', '-')) *
          (n.textContent!.endsWith('K') ? 1000 : 1),
        // A y tick's baseline is 9 px under its grid line.
        at: along === 'x' ? Number(n.getAttribute('x')) : Number(n.getAttribute('y')) - 9,
      })),
    axis,
  );
  expect(ticks.length).toBeGreaterThan(1);
  const [a, b] = [ticks[0]!, ticks.at(-1)!];
  return (value: number) => a.at + ((value - a.value) / (b.value - a.value)) * (b.at - a.at);
};

test('scatter picture draws both axis names, every group and one mark per dot in its shape', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const texts = (await boxesOf(picture)).map((b) => b.text);
  for (const text of [
    '↑ Hours to merge',
    'Lines changed →',
    'Mobile app',
    'Web',
    'Services',
    '12',
    '11',
    'Offline mode',
    'Search rewrite',
    'Trend',
  ])
    expect(texts).toContain(text);
  const marks = await marksOf(picture);
  expect(marks).toHaveLength(34);
  for (const [group, { dots }] of sample().groups.entries()) {
    const own = marks.filter((m) => m.group === group);
    expect(own).toHaveLength(dots.length);
    expect(new Set(own.map((m) => `${m.shape} ${m.element}`))).toEqual(
      new Set([`${SHAPES[group]} ${DRAWN_AS[SHAPES[group]!]}`]),
    );
  }
});

test('scatter picture puts each dot at its value on both axes', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const x = await axisOf(picture, 'x');
  const y = await axisOf(picture, 'y');
  const marks = await marksOf(picture);
  expect(marks).toHaveLength(34);
  for (const { group, dot, x: atX, y: atY } of marks) {
    const [vx, vy] = sample().groups[group]!.dots[dot]!;
    expect(atX).toBeCloseTo(x(vx), 1);
    expect(atY).toBeCloseTo(y(vy), 1);
  }
});

test('scatter picture draws the trend through every dot, whatever its group', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const x = await axisOf(picture, 'x');
  const y = await axisOf(picture, 'y');
  const dots = sample().groups.flatMap((g) => g.dots);
  const mean = (at: 0 | 1) => dots.reduce((t, d) => t + d[at], 0) / dots.length;
  const slope =
    dots.reduce((t, [a, b]) => t + (a - mean(0)) * (b - mean(1)), 0) /
    dots.reduce((t, [a]) => t + (a - mean(0)) ** 2, 0);
  const at = (value: number) => mean(1) + slope * (value - mean(0));
  const [low, high] = [Math.min(...dots.map((d) => d[0])), Math.max(...dots.map((d) => d[0]))];
  const line = await picture
    .locator('line[data-trend]')
    .evaluate((n) => ['x1', 'y1', 'x2', 'y2'].map((a) => Number(n.getAttribute(a))));
  [x(low), y(at(low)), x(high), y(at(high))].forEach((wanted, i) =>
    expect(line[i]).toBeCloseTo(wanted, 1),
  );
});

test('scatter picture draws no trend and no word for it when trend is false', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { trend: false }));

  await noError(page);
  expect(await marksOf(picture)).toHaveLength(34);
  await expect(picture.locator('[data-trend]')).toHaveCount(0);
  await expect(picture.locator('svg text', { hasText: 'Trend' })).toHaveCount(0);
  await expect(picture.locator('figcaption')).not.toContainText('trend');
});

for (const [slot, size] of Object.entries(SLOT_SIZE)) {
  test(`scatter picture keeps five names and every other text clear in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, fiveNames));

    await noError(page);
    await expect(picture.locator('[data-name]')).toHaveCount(5);
    const boxes = await boxesOf(picture);
    expect(boxes.length).toBeGreaterThan(14);
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.text} / ${b.text}`).toBe(false)),
    );
    const origin = (await picture.boundingBox())!;
    for (const b of boxes) {
      expect(b.x, b.text).toBeGreaterThanOrEqual(origin.x);
      expect(b.x + b.w, b.text).toBeLessThanOrEqual(origin.x + size.width);
      expect(b.y + b.h, b.text).toBeLessThanOrEqual(origin.y + size.height);
    }
  });

  for (const surface of ['light', 'dark']) {
    test(`scatter picture draws the sample in the ${slot} slot on a ${surface} slide`, async ({
      mount,
      page,
    }) => {
      const picture = await drawFile(mount, page, app, fileFor(KIND, { slot, surface }));

      await noError(page);
      await expect(picture.locator('[data-dot]')).toHaveCount(34);
      await expect(picture.locator('[data-name]')).toHaveCount(2);
    });
  }
}

for (const slot of ['image', 'column']) {
  test(`scatter picture keeps the sample's names off the trend in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }));

    await noError(page);
    await expect(picture.locator('[data-name]')).toHaveCount(2);
    // The strips under the names cut the trend line only, through its mask.
    await expect(picture.locator('mask [data-cut]')).toHaveCount(2);
    await expect(picture.locator('line[data-trend]')).toHaveAttribute('mask', /url\(#/);
    // How many points along the trend lie in a name's letters.
    const onNames = await picture.locator('svg').evaluate((svg) => {
      const line = svg.querySelector<SVGLineElement>('line[data-trend]')!;
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((a) => Number(line.getAttribute(a)));
      return [...svg.querySelectorAll<SVGTextElement>('[data-name]')].map((text) => {
        const { x, width } = text.getBBox();
        const baseline = Number(text.getAttribute('y'));
        return Array.from({ length: 1001 }, (_, i) => i / 1000).filter((at) => {
          const px = x1! + (x2! - x1!) * at;
          const py = y1! + (y2! - y1!) * at;
          return px > x && px < x + width && py > baseline - 21 && py < baseline + 7;
        }).length;
      });
    });
    expect(onNames).toEqual([0, 0]);
  });
}

test('scatter picture draws 300 dots in the image slot', async ({ mount, page }) => {
  const groups = [{ name: 'All teams', dots: spread(300) }];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { groups, names: undefined }));

  await noError(page);
  await expect(picture.locator('[data-dot]')).toHaveCount(300);
});

test('scatter picture refuses a name with no room beside its dot', async ({ mount, page }) => {
  // Four names take the four sides of one place, so the fifth has none.
  const dots = [
    [50, 50],
    [50, 50],
    [50, 50],
    [50, 50],
    [50, 50],
    [0, 0],
    [100, 100],
  ];
  const labels = ['Search', 'Payments', 'Checkout', 'Pricing', 'Offline mode'];
  await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      {},
      {
        groups: [{ name: 'Web', dots }],
        names: labels.map((label, i) => ({ group: 'Web', dot: i + 1, label })),
      },
    ),
  );

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'Rendering failed: The scatter has no room for the name "Offline mode" beside its dot: name fewer dots, shorten the name, or use a wider slot.',
  );
});

test('scatter picture refuses group and axis names that cannot fit a column', async ({
  mount,
  page,
}) => {
  const groups = ['A', 'B', 'C'].map((letter) => ({
    name: 'W'.repeat(19) + letter,
    dots: spread(3),
  }));
  await drawFile(
    mount,
    page,
    app,
    fileFor(
      KIND,
      { slot: 'column' },
      { x: 'W'.repeat(40), y: 'W'.repeat(40), groups, names: undefined },
    ),
  );

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    "Rendering failed: The scatter doesn't fit this slot: shorten the axis names or the group names, or put it in a wider slot.",
  );
});

test('scatter picture draws a named quiet dot above the highlighted dots on it', async ({
  mount,
  page,
}) => {
  const groups = [
    {
      name: 'Mobile app',
      highlight: true,
      dots: [
        [50, 50],
        [0, 0],
      ],
    },
    {
      name: 'Web',
      dots: [
        [50, 50],
        [100, 100],
      ],
    },
  ];
  const names = [{ group: 'Web', dot: 1, label: 'Offline mode' }];
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { groups, names }));

  const order = (await marksOf(picture)).map((m) => `${m.group}.${m.dot}`);
  // The quiet dot that has no name, then the highlighted ones, then the named one.
  expect(order).toEqual(['1.1', '0.0', '0.1', '1.0']);
});

test('scatter picture says its axes, groups, trend and named dots in words', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await expect(picture.locator('figcaption')).toHaveText(
    'Scatter of Hours to merge (up) by Lines changed (across). Mobile app: 12 dots, highlighted. Web: 11 dots. Services: 11 dots. The trend rises. Offline mode (Mobile app): Lines changed 640, Hours to merge 58.2. Search rewrite (Web): Lines changed 1,150, Hours to merge 44.7.',
  );
});

// What the design page draws: 96 merge requests in three teams.
const teams = (lit: boolean) => [
  {
    name: 'Mobile app',
    highlight: lit,
    dots: spread(18, 29).map(([x, y]) => [x, Math.round((y + 14) * 10) / 10]),
  },
  { name: 'Web', dots: spread(40, 11) },
  { name: 'Services', dots: spread(38, 77) },
];

const shots: [string, Record<string, unknown>, Record<string, unknown>][] = [
  ['light', {}, {}],
  ['dark', { surface: 'dark', slot: 'image-points' }, {}],
  ['no-highlight', {}, { groups: teams(false), names: undefined }],
  ['300-dots', {}, { groups: [{ name: 'All teams', dots: spread(300) }], names: undefined }],
  ['column', { slot: 'column' }, {}],
  [
    'midnight',
    {
      look: {
        ...sampleDeck.look,
        palette: {
          ...sampleDeck.look.palette,
          tokens: palettes.palettes.find((p) => p.name === 'midnight')!.tokens,
        },
      },
    },
    {},
  ],
];

for (const [name, file, data] of shots) {
  test(`screenshot: scatter picture ${name}`, async ({ mount, page }) => {
    const picture = await drawFile(mount, page, app, fileFor(KIND, file, data));
    await noError(page);
    await expect(picture).toHaveScreenshot(`scatter-${name}.png`);
  });
}
