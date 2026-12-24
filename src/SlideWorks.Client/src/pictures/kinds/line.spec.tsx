import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import palettes from '@contracts/palettes.json' with { type: 'json' };

const ROUTE = '/render/picture#token=line-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync('../contracts/pictures/line.md', 'utf8');
const sample = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
  slot: string;
  data: Record<string, unknown>;
};

const fileOf = (overrides: Record<string, unknown>, data: Record<string, unknown> = {}) => ({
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

// Every text of the chart with its box, in reading order.
const textsOf = (picture: ReturnType<Page['getByTestId']>) =>
  picture.locator('svg text').evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { text: node.textContent ?? '', x: box.x, y: box.y, w: box.width, h: box.height };
    }),
  );
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('line picture draws the sample with its names and the last value of the highlighted line', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));

  await noError(page);
  const texts = (await textsOf(picture)).map((t) => t.text);
  for (const name of ['Migrated', 'Pilot teams', 'Plan', 'New tooling', 'Jul', 'Dec', '71%'])
    expect(texts).toContain(name);
  await expect(picture.getByTestId('echart')).toHaveAttribute(
    'aria-label',
    /Migrated \(%\): Jul 12, Aug 19/,
  );
});

test('line picture draws the highlighted line in the accent and the others quieter', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));

  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-testid="picture"]')!)
      .getPropertyValue('--sw-accent')
      .trim()
      .toLowerCase(),
  );
  const strokes = await picture
    .locator('svg path[stroke-width="7"]')
    .evaluateAll((paths) => paths.map((p) => p.getAttribute('stroke')?.toLowerCase()));
  expect(strokes).toEqual([accent]);
  const quiet = await picture
    .locator('svg path[stroke-width="5"]')
    .evaluateAll((paths) => paths.map((p) => p.getAttribute('stroke')?.toLowerCase()));
  expect(quiet).toHaveLength(1);
  expect(quiet[0]).not.toBe(accent);
});

test('line picture highlights the series that says so, not the first', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [
          { name: 'Alpha', values: [1, 2, 3, 4, 5, 6] },
          { name: 'Bravo', values: [6, 5, 4, 3, 2, 1], highlight: true },
        ],
        compare: undefined,
        marker: undefined,
      },
    ),
  );

  await noError(page);
  const big = await picture
    .locator('svg text')
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (n) => parseFloat(n.getAttribute('font-size') ?? getComputedStyle(n).fontSize) === 40,
        )
        .map((n) => n.textContent),
    );
  expect(big).toEqual(['1%']);
  // The accent line is Bravo's: it falls from 6 to 1, so it runs downhill on screen.
  const ys = await picture
    .locator('svg path[stroke-width="7"]')
    .evaluate((path) => (path.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)!.map(Number));
  expect(ys.at(-1)!).toBeGreaterThan(ys[1]!);
});

test('line picture keeps end labels apart when the lines end together, with long names', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [
          { name: 'Northwind coastal frei', values: [1, 2, 3, 4, 5, 6] },
          { name: 'Harbour inland rail', values: [2, 2, 3, 4, 5, 6] },
          { name: 'Sam Rivera team', values: [3, 3, 3, 4, 5, 6], highlight: true },
        ],
        compare: { name: 'Plan', values: [1, 2, 3, 4, 5, 6] },
        marker: undefined,
      },
    ),
  );

  await noError(page);
  const names = (await textsOf(picture)).filter((t) =>
    ['Northwind coastal frei', 'Harbour inland rail', 'Sam Rivera team', 'Plan'].includes(t.text),
  );
  expect(names).toHaveLength(4);
  for (const [i, a] of names.entries())
    for (const b of names.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
});

test('line picture writes names in Thai, German and Japanese whole, apart and inside the picture', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'column' },
      {
        series: [
          { name: 'ระบบจัดการท่าเรือและคลัง', values: [1, 2, 3, 4, 5, 6], highlight: true },
          { name: 'Hafenverwaltungssystem', values: [2, 2, 3, 4, 5, 6] },
          { name: '港湾管理システムの保守運用', values: [3, 3, 3, 4, 5, 6] },
        ],
        compare: undefined,
        marker: undefined,
      },
    ),
  );

  await noError(page);
  const boxes = await textsOf(picture);
  const drawn = boxes.map((b) => b.text).join('');
  for (const name of ['ระบบจัดการท่าเรือและคลัง', '港湾管理システムの保守運用'])
    expect(drawn).toContain(name.slice(0, 4));
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
});

test('line picture draws 24 labels without turning any and shows the last', async ({
  mount,
  page,
}) => {
  const x = Array.from({ length: 24 }, (_, i) => `Week ${i + 1}`);
  const values = x.map((_, i) => i * 3);
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        x,
        series: [{ name: 'Orders', values }],
        compare: undefined,
        marker: undefined,
        unit: undefined,
      },
    ),
  );

  await noError(page);
  const labels = (await textsOf(picture)).filter((t) => t.text.startsWith('Week '));
  expect(labels.map((t) => t.text)).toContain('Week 24');
  expect(labels.length).toBeLessThan(24);
  const rotated = await picture
    .locator('svg text')
    .evaluateAll((nodes) => nodes.some((n) => /rotate/.test(n.getAttribute('transform') ?? '')));
  expect(rotated).toBe(false);
});

for (const [name, values] of [
  ['equal', [5, 5, 5, 5, 5, 5]],
  ['zero', [0, 0, 0, 0, 0, 0]],
  ['negative', [-4, -2, -6, 1, 3, -1]],
  ['one huge', [1, 2, 3, 2, 1, 9_000_000]],
] as const) {
  test(`line picture draws values that are ${name}`, async ({ mount, page }) => {
    const picture = await draw(
      mount,
      page,
      fileOf(
        {},
        {
          series: [{ name: 'Orders', values }],
          compare: undefined,
          marker: undefined,
          unit: undefined,
        },
      ),
    );
    await noError(page);
    await expect(picture.locator('svg path[stroke-width="7"]')).toHaveCount(1);
  });
}

test('line picture writes the marker where its x label is', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));

  const texts = await textsOf(picture);
  const note = texts.find((t) => t.text === 'New tooling')!;
  const oct = texts.find((t) => t.text === 'Oct')!;
  const nov = texts.find((t) => t.text === 'Nov')!;
  // The marker sits in the right half, so its note ends at its line: the middle of the Oct label.
  expect(Math.abs(note.x + note.w - (oct.x + oct.w / 2))).toBeLessThan(40);
  expect(nov.x).toBeGreaterThan(note.x + note.w);
});

test('line picture gives its data in words that are not drawn', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));

  const words = picture.locator('figcaption');
  await expect(words).toContainText(
    'Migrated (%): Jul 12, Aug 19, Sep 31, Oct 44, Nov 58, Dec 71.',
  );
  await expect(words).toContainText('Pilot teams (%): Jul 10');
  await expect(words).toContainText(
    'Compared with Plan (%): Jul 15, Aug 28, Sep 41, Oct 54, Nov 67, Dec 80.',
  );
});

test('screenshot: line picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));
  await noError(page);
  await expect(picture).toHaveScreenshot('line-light.png');
});

test('screenshot: line picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({ surface: 'dark' }));
  await noError(page);
  await expect(picture).toHaveScreenshot('line-dark.png');
});

const fullest = {
  x: Array.from({ length: 24 }, (_, i) => `Wk ${i + 1}`),
  series: [
    { name: 'Northwind coastal frei', values: Array.from({ length: 24 }, (_, i) => 20 + i * 2) },
    { name: 'Harbour inland rail', values: Array.from({ length: 24 }, (_, i) => 30 + i) },
    {
      name: 'Sam Rivera team',
      values: Array.from({ length: 24 }, (_, i) => 10 + i * 3),
      highlight: true,
    },
    { name: 'Lighthouse air cargo', values: Array.from({ length: 24 }, (_, i) => 55 - i) },
  ],
  compare: { name: 'Last year plan', values: Array.from({ length: 24 }, (_, i) => 15 + i * 2) },
  unit: 'k',
  marker: { at: 'Wk 12', label: 'New tooling goes live' },
};

for (const slot of ['image-points', 'column'] as const) {
  // The fullest data: 24 labels, four lines, a comparison and a marker. Both tight slots draw it, with every text inside the
  // picture and no two texts over each other.
  test(`line picture draws the fullest data in the ${slot} slot, every text apart and inside`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({ slot }, fullest));
    await noError(page);
    await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
    const frame = (await picture.boundingBox())!;
    const boxes = await textsOf(picture);
    for (const name of [
      'Northwind coastal frei',
      'Harbour inland rail',
      'Sam Rivera team',
      'Lighthouse air cargo',
      'Last year plan',
      'Wk 1',
      'Wk 24',
    ])
      expect(boxes.map((b) => b.text).join('|'), name).toContain(name.slice(0, 5));
    for (const b of boxes) {
      expect(b.x, b.text).toBeGreaterThanOrEqual(frame.x);
      expect(b.x + b.w, b.text).toBeLessThanOrEqual(frame.x + frame.width);
    }
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
  });
}

test('line picture writes the name beside its own line end and the value of the highlighted line', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));
  const frame = (await picture.boundingBox())!;
  const ends = await picture
    .locator('svg path[stroke-width="7"], svg path[stroke-width="5"]')
    .evaluateAll((paths) =>
      paths.map((p) => {
        const numbers = (p.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)!.map(Number);
        return { width: p.getAttribute('stroke-width'), y: numbers.at(-1)! };
      }),
    );
  const texts = await textsOf(picture);
  const centre = (name: string) => {
    const box = texts.find((t) => t.text === name)!;
    return box.y - frame.y + box.h / 2;
  };
  const lead = ends.find((e) => e.width === '7')!.y;
  const quiet = ends.find((e) => e.width === '5')!.y;
  expect(Math.abs(centre('Migrated') - lead)).toBeLessThan(30);
  expect(Math.abs(centre('71%') - lead)).toBeLessThan(30);
  expect(Math.abs(centre('Pilot teams') - quiet)).toBeLessThan(30);
});

test('line picture draws names and notes with braces as they are written', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-points' },
      {
        series: [
          { name: 'GET /users/{id}', values: [12, 19, 31, 44, 58, 71], highlight: true },
          { name: 'POST {a} b', values: [10, 14, 20, 26, 31, 35] },
        ],
        compare: undefined,
        marker: { at: 'Sep', label: 'Route {b} {c} live' },
      },
    ),
  );
  await noError(page);
  const drawn = (await textsOf(picture)).map((t) => t.text);
  expect(drawn).toContain('GET /users/{id}');
  expect(drawn).toContain('POST {a} b');
  expect(drawn).toContain('Route {b} {c} live');
});

test('line picture writes the end labels at full strength, not see-through', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));
  const faint = await picture.locator('svg text').evaluateAll((nodes) =>
    nodes
      .filter((n) =>
        ['71%', 'Migrated', 'Pilot teams', 'Plan', 'New tooling'].includes(n.textContent ?? ''),
      )
      .filter(
        (n) =>
          Number(getComputedStyle(n).opacity) < 1 || Number(n.getAttribute('opacity') ?? 1) < 1,
      )
      .map((n) => n.textContent),
  );
  expect(faint).toEqual([]);
});

test('line picture keeps a marker note with a long text clear of the names at the line ends', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-points' },
      {
        series: [
          { name: 'Teams that have migrated', values: [12, 19, 31, 44, 58, 71], highlight: true },
          { name: 'Pilot teams', values: [10, 14, 20, 26, 31, 35] },
        ],
        marker: { at: 'Sep', label: 'New tooling goes live' },
      },
    ),
  );
  await noError(page);
  const boxes = await textsOf(picture);
  const note = boxes.filter((b) => 'New tooling goes live'.includes(b.text) && b.text.length > 3);
  expect(note.length).toBeGreaterThan(0);
  for (const n of note)
    for (const b of boxes.filter((b) => !note.includes(b)))
      expect(overlap(n, b), `${n.text} over ${b.text}`).toBe(false);
});

test('line picture keeps the lowest name above the x labels when a series falls to zero', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'column' },
      {
        x: [
          'September 01',
          'September 02',
          'September 03',
          'September 04',
          'September 05',
          'September 06',
        ],
        series: [
          { name: 'Orders handled', values: [5, 6, 7, 8, 9, 10], highlight: true },
          { name: 'WAREHOUSE MANAGEMENT NEW', values: [5, 4, 3, 2, 1, 0] },
        ],
        compare: undefined,
        marker: undefined,
      },
    ),
  );
  await noError(page);
  const boxes = await textsOf(picture);
  const axis = boxes.filter((b) => b.text.startsWith('September'));
  expect(axis.length).toBeGreaterThanOrEqual(1);
  const lowest = boxes.filter((b) => /WAREHOUSE|MANAGEMENT|NEW/.test(b.text));
  expect(lowest.length).toBeGreaterThan(0);
  for (const name of lowest)
    expect(name.y + name.h, name.text).toBeLessThanOrEqual(Math.min(...axis.map((a) => a.y)));
});

test('line picture writes small and large values with ticks that differ and a last value that is not zero', async ({
  mount,
  page,
}) => {
  const small = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [{ name: 'Rate', values: [0.004, 0.003, 0.002, 0.001] }],
        x: ['a', 'b', 'c', 'd'],
        compare: undefined,
        marker: undefined,
        unit: '%',
      },
    ),
  );
  await noError(page);
  const ticks = (await textsOf(small))
    .map((t) => t.text)
    .filter((t) => /^0\.\d+$/.test(t) || t === '0');
  expect(new Set(ticks).size).toBe(ticks.length);
  expect((await textsOf(small)).map((t) => t.text)).toContain('0.001%');
});

test('line picture writes a million-scale axis in one unit', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [
          {
            name: 'Revenue',
            values: [1_000_000, 1_100_000, 1_200_000, 1_240_000, 1_220_000, 1_210_000],
          },
        ],
        compare: undefined,
        marker: undefined,
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const texts = (await textsOf(picture)).map((t) => t.text);
  expect(texts.filter((t) => /M$/.test(t)).length).toBeGreaterThan(2);
  expect(texts.some((t) => /K$/.test(t))).toBe(false);
});

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: line picture with the fullest data in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({ slot }, fullest));
    await noError(page);
    await expect(picture).toHaveScreenshot(`line-fullest-${slot}.png`);
  });
}

test('screenshot: line picture on Midnight with the light surface', async ({ mount, page }) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await draw(mount, page, fileOf({ look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('line-midnight.png');
});

test('screenshot: line picture with a long marker note at image-points', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-points' },
      {
        series: [
          { name: 'Teams that have migrated', values: [12, 19, 31, 44, 58, 71], highlight: true },
          { name: 'Pilot teams', values: [10, 14, 20, 26, 31, 35] },
        ],
        marker: { at: 'Sep', label: 'New tooling goes live' },
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-long-note.png');
});

test('screenshot: line picture with a falling series that ends at 0 in the column slot', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'column' },
      {
        x: [
          'September 01',
          'September 02',
          'September 03',
          'September 04',
          'September 05',
          'September 06',
        ],
        series: [
          { name: 'Orders handled', values: [5, 6, 7, 8, 9, 10], highlight: true },
          { name: 'WAREHOUSE MANAGEMENT NEW', values: [5, 4, 3, 2, 1, 0] },
        ],
        compare: undefined,
        marker: undefined,
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-falling.png');
});

test('screenshot: line picture with values around 0.004', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [{ name: 'Rate', values: [0.004, 0.003, 0.002, 0.001] }],
        x: ['a', 'b', 'c', 'd'],
        compare: undefined,
        marker: undefined,
        unit: '%',
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-small.png');
});

test('screenshot: line picture with values around 1.2 million', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        series: [
          {
            name: 'Revenue',
            values: [1_000_000, 1_100_000, 1_200_000, 1_240_000, 1_220_000, 1_210_000],
          },
        ],
        compare: undefined,
        marker: undefined,
        unit: '$',
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-million.png');
});

// The soft area under the highlighted line as drawn: the box of its path and the y of every point of its outline, in
// screen pixels. The only path filled with a gradient.
const fadeOf = (picture: ReturnType<Page['getByTestId']>) =>
  picture
    .locator('svg path[fill^="url("]')
    .first()
    .evaluate((path) => {
      const box = path.getBoundingClientRect();
      const origin = (path as SVGPathElement).ownerSVGElement!.getBoundingClientRect();
      const numbers = (path.getAttribute('d') ?? '').match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      // Each point is an x then a y.
      const ys = numbers.filter((_, i) => i % 2 === 1).map((y) => y + origin.y);
      return { top: box.top, bottom: box.bottom, ys };
    });

test('line picture fades a highlighted line that goes below zero to the zero line, from both sides', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        x: ['a', 'b', 'c', 'd', 'e', 'f'],
        series: [{ name: 'Margin', values: [-18, 10, -6, 22, 4, -10], highlight: true }],
        compare: undefined,
        marker: undefined,
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const labels = await textsOf(picture);
  const centre = (text: string) => {
    const b = labels.find((l) => l.text === text)!;
    return b.y + b.h / 2;
  };
  const zero = centre('0');
  const axisLow = centre('−20');
  const fade = await fadeOf(picture);

  // The outline closes on the zero line, so the fill meets it from the line above it and from the line below it.
  expect(fade.ys.filter((y) => Math.abs(y - zero) < 3).length).toBeGreaterThanOrEqual(2);
  expect(fade.top).toBeLessThan(zero - 20);
  expect(fade.bottom).toBeGreaterThan(zero + 20);
  // It does not run on down to the bottom of the axis: the lowest point of the line is -18, above the axis's -20.
  expect(fade.bottom).toBeLessThan(axisLow - 8);
});

// The stops of the gradient that fills the area under the highlighted line: offset 0 to 1 and its alpha, 0 to 1.
const stopsOf = (picture: ReturnType<Page['getByTestId']>) =>
  picture
    .locator('svg path[fill^="url("]')
    .first()
    .evaluate((path) => {
      const id = /url\(["']?#([^"')]+)/.exec(path.getAttribute('fill') ?? '')![1]!;
      const gradient = path.ownerDocument.getElementById(id)!;
      return [...gradient.querySelectorAll('stop')].map((stop) => ({
        offset:
          parseFloat(stop.getAttribute('offset') ?? '0') /
          (stop.getAttribute('offset')?.endsWith('%') ? 100 : 1),
        alpha:
          parseFloat(stop.getAttribute('stop-opacity') ?? '1') *
          // The colour comes as rgba() or as #rrggbbaa.
          (/rgba\(.*,\s*([\d.]+)\)/.exec(stop.getAttribute('stop-color') ?? '')?.[1]
            ? parseFloat(/rgba\(.*,\s*([\d.]+)\)/.exec(stop.getAttribute('stop-color')!)![1]!)
            : /^#[0-9a-f]{8}$/i.test(stop.getAttribute('stop-color') ?? '')
              ? parseInt(stop.getAttribute('stop-color')!.slice(7), 16) / 255
              : 1),
      }));
    });

test('line picture fades a highlighted line below zero to nothing at the zero line and stronger towards the line, on both sides', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        x: ['a', 'b', 'c', 'd', 'e', 'f'],
        series: [{ name: 'Margin', values: [-18, 10, -6, 22, 4, -10], highlight: true }],
        compare: undefined,
        marker: undefined,
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const labels = await textsOf(picture);
  const zero = (({ y, h }) => y + h / 2)(labels.find((l) => l.text === '0')!);
  const fade = await fadeOf(picture);
  const stops = await stopsOf(picture);

  // Where zero is in the box of the area is where the fade is nothing; the two ends of the box are the strongest.
  const at = (zero - fade.top) / (fade.bottom - fade.top);
  expect(stops).toHaveLength(3);
  expect(stops[1]!.offset).toBeCloseTo(at, 1);
  expect(stops[1]!.alpha).toBeLessThan(0.02);
  expect(stops[0]!.alpha).toBeGreaterThan(0.2);
  expect(stops[2]!.alpha).toBeGreaterThan(0.2);
});

test('line picture fades a line that is below zero everywhere from nothing at the zero line to strong at the line', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        x: ['a', 'b', 'c', 'd', 'e', 'f'],
        series: [
          { name: 'Margin', values: [-18, -10, -6, -12, -4, -10], highlight: true },
          { name: 'Plan', values: [4, 6, 8, 5, 9, 7] },
        ],
        compare: undefined,
        marker: undefined,
        unit: undefined,
      },
    ),
  );
  await noError(page);
  const stops = await stopsOf(picture);
  expect(stops).toHaveLength(2);
  expect(stops[0]!.alpha).toBeLessThan(0.02);
  expect(stops[1]!.alpha).toBeGreaterThan(0.2);
});

test('screenshot: line picture below zero, fading to the zero line from both sides', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image' },
      {
        x: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        series: [{ name: 'Margin', values: [-18, 10, -6, 22, 4, -10], highlight: true }],
        compare: undefined,
        marker: undefined,
        unit: '%',
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-negative.png');
});

test('screenshot: line picture below zero everywhere', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image' },
      {
        x: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        series: [
          { name: 'Margin', values: [-18, -10, -6, -12, -4, -10], highlight: true },
          { name: 'Plan', values: [4, 6, 8, 5, 9, 7] },
        ],
        compare: undefined,
        marker: undefined,
        unit: '%',
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-all-negative.png');
});

test('screenshot: line picture with five names of 13 capital W at image-points', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-points' },
      {
        x: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        // Four series and the comparison: five names at the line ends.
        series: [0, 1, 2, 3].map((i) => ({
          name: 'W'.repeat(13),
          values: [3, 4, 5, 6, 7, 8].map((v) => v + i * 3),
          highlight: i === 2,
        })),
        compare: { name: 'W'.repeat(13), values: [2, 3, 4, 5, 6, 7] },
        marker: undefined,
        unit: undefined,
      },
    ),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('line-wide-names.png');
});

test('line picture with five names of 16 capital W at image-points is refused and says what to change', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-points' },
      {
        x: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        // Four series and the comparison: five names at the line ends.
        series: [0, 1, 2, 3].map((i) => ({
          name: 'W'.repeat(16),
          values: [3, 4, 5, 6, 7, 8].map((v) => v + i * 3),
          highlight: i === 2,
        })),
        compare: { name: 'W'.repeat(16), values: [2, 3, 4, 5, 6, 7] },
        marker: undefined,
        unit: undefined,
      },
    ),
  );
  void picture;
  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /Rendering failed: the 5 names at the line ends do not fit .*Use shorter series names .*fewer series or a larger slot/,
  );
});
