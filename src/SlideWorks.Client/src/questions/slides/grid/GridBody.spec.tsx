import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import palettesJson from '@contracts/palettes.json' with { type: 'json' };
import type { LookView } from '../../../api/types';
import type { PollControlView } from '../../../polls/types';
import { PollScreenFixture } from '../../../slides/PollScreenFixture';
import { SlideRenderer } from '../../../slides/SlideRenderer';
import type { Slots } from '../../../slides/slots';
import { contrastRatio } from '../../../templates/editor/contrast';
import { fitFixture } from '../../../test-support/fixtures/fitFixtures';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../test-support/fixtures/questionStates';
import type { GridResults } from '../../types';
import { overflows, slide } from '../releaseTwoSlide.helpers';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../testIds';
import {
  gridDiscTestId,
  gridDotsTestId,
  gridIdeaTestId,
  gridLineTestId,
  GRID_SLIDE_TEST_IDS,
} from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

type Rows = GridResults['rows'];
type Dots = GridResults['dots'];

// The design's five ideas and where the room put them on average.
const FIVE = [
  'Deploy in one step',
  'Faster test runs',
  'New-starter guide',
  'Dark mode',
  'Split the monolith',
];
const FIVE_ROWS: Rows = [
  { x: 300, y: 840 },
  { x: 620, y: 740 },
  { x: 200, y: 550 },
  { x: 400, y: 200 },
  { x: 880, y: 620 },
];

// The answers around each average, as the server groups them: the middles of a 50 by 50 grid of cells.
const dotsAround = (rows: Rows): Dots => {
  const cell = (value: number) => Math.min(49, Math.max(0, Math.floor(value / 20))) * 20 + 10;
  const dots = new Map<string, Dots[number]>();
  rows.forEach((row, item) => {
    if (row === null) return;
    for (let i = 0; i < 38; i++) {
      const x = cell(row.x + ((i * 47) % 181) - 90);
      const y = cell(row.y + ((i * 83) % 179) - 89);
      const key = `${item} ${x} ${y}`;
      dots.set(key, [item, x, y, (dots.get(key)?.[3] ?? 0) + 1]);
    }
  });
  return [...dots.values()];
};

const EIGHT = fitFixture('gridEight').slots as Slots['grid'];
// Three ideas on one spot, two close by and one in each of three corners.
const CROWD: Rows = [
  { x: 500, y: 500 },
  { x: 500, y: 500 },
  { x: 500, y: 500 },
  { x: 0, y: 0 },
  { x: 1000, y: 1000 },
  { x: 0, y: 1000 },
  { x: 800, y: 300 },
  { x: 815, y: 320 },
];

type Shown = {
  items?: string[];
  rows?: Rows | null;
  dots?: Dots;
  x?: [string, string];
  y?: [string, string];
  question?: string;
  palette?: string;
  look?: Partial<LookView>;
  view?: Partial<PollControlView>;
};

// The whole slide with the presenter's view behind it; `rows: null` is a slide with no live data.
function gridSlide({
  items = FIVE,
  rows = FIVE_ROWS,
  dots,
  x = ['Less effort', 'More effort'],
  y = ['Less value', 'More value'],
  question = 'Where does each idea belong?',
  palette = 'cobalt',
  look = {},
  view = {},
}: Shown = {}) {
  const slots: Slots['grid'] = { question, items, x, y };
  const control =
    rows === null
      ? null
      : questionControlView('grid', {
          options: items,
          ask: { type: 'grid', x, y },
          results: { type: 'grid', rows, dots: dots ?? dotsAround(rows) },
          ...view,
        });
  return (
    <PollScreenFixture control={control}>
      <SlideRenderer
        slide={{ number: 6, layout: 'grid', part: null, deepDive: false, slots }}
        deck={{
          title: 'Ship smaller',
          author: 'Sam Rivera',
          parts: [],
          deepDives: [],
          look: lookViewOf('talk', palette, look),
        }}
        total={6}
        step={0}
      />
    </PollScreenFixture>
  );
}

const plot = (page: Page) => page.getByTestId(GRID_SLIDE_TEST_IDS.plot);

const plotBox = async (page: Page) => (await plot(page).boundingBox())!;

// The centre and size of an idea's disc, from the plot's top left corner.
async function disc(page: Page, position: number) {
  const frame = await plotBox(page);
  const box = (await page
    .getByTestId(gridDiscTestId(position))
    .locator('circle')
    .first()
    .boundingBox())!;
  return {
    x: box.x + box.width / 2 - frame.x,
    y: box.y + box.height / 2 - frame.y,
    size: box.width,
    frame,
  };
}

// Every disc is whole inside the grid and apart from every other, and its number is what is painted at its centre.
async function expectReadable(page: Page, count: number) {
  const discs = [];
  for (let position = 0; position < count; position++) {
    const found = await disc(page, position);
    discs.push(found);
    expect(found.x - found.size / 2).toBeGreaterThanOrEqual(0);
    expect(found.y - found.size / 2).toBeGreaterThanOrEqual(0);
    expect(found.x + found.size / 2).toBeLessThanOrEqual(found.frame.width);
    expect(found.y + found.size / 2).toBeLessThanOrEqual(found.frame.height);
    const text = page.getByTestId(gridDiscTestId(position)).locator('text');
    await expect(text).toHaveText(String(position + 1));
    const painted = await text.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return top?.closest('g') === node.closest('g');
    });
    expect(painted, `number ${position + 1} is on top`).toBe(true);
  }
  for (const [i, a] of discs.entries()) {
    for (const b of discs.slice(i + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.size);
    }
  }
  return discs;
}

const drawing = async (page: Page) => {
  await expect(plot(page)).toBeVisible();
  return plot(page).evaluate((svg) => svg.outerHTML);
};

test('grid draws its kicker, question, axes and ideas', async ({ mount, page }) => {
  const slots = LAYOUT_SLOTS.grid;
  await mount(slide('grid', slots));

  await expect(page.getByTestId(IDS.question)).toHaveText(slots.question);
  for (const text of [...slots.items, ...slots.x, ...slots.y]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.getByTestId(IDS.kicker)).toHaveText('2×2 grid');
});

test('grid at its fullest stays inside the body', async ({ mount, page }) => {
  await mount(slide('grid', fitFixture('gridEight').slots));

  await expect(page.locator('li')).toHaveCount(8);
  expect(await overflows(page)).toBe(0);
});

test('puts high values at the top and right', async ({ mount, page }) => {
  await mount(
    gridSlide({
      items: ['Low', 'High'],
      rows: [
        { x: 100, y: 200 },
        { x: 900, y: 700 },
      ],
    }),
  );

  const low = await disc(page, 0);
  const high = await disc(page, 1);
  const { width, height } = low.frame;
  expect(low.x).toBeLessThan(width / 4);
  expect(low.y).toBeGreaterThan(height / 2);
  expect(high.x).toBeGreaterThan((width * 3) / 4);
  expect(high.y).toBeLessThan(height / 2);
  const at = async (text: string) => (await page.getByText(text, { exact: true }).boundingBox())!;
  expect((await at('More value')).y).toBeLessThan(low.frame.y);
  expect((await at('Less value')).y).toBeGreaterThan(low.frame.y + height);
  expect((await at('Less effort')).x).toBeLessThan(low.frame.x + width / 3);
  expect((await at('More effort')).x).toBeGreaterThan(low.frame.x + (width * 2) / 3);
  // Discs that overlap nothing stay on their spots, with no line.
  await expect(page.getByTestId(gridLineTestId(0))).toHaveCount(0);
  await expect(page.getByTestId(IDS.note)).toHaveText('Large: the average. Small: each answer.');
});

test('keeps every number readable when averages overlap', async ({ mount, page }) => {
  await mount(gridSlide({ items: EIGHT.items, rows: CROWD }));

  await expectReadable(page, 8);
  // The three on one spot each moved off it, and their lines end at that one spot.
  const ends = [];
  for (const position of [0, 1, 2]) {
    const line = page.getByTestId(gridLineTestId(position));
    ends.push(await line.evaluate((l) => [l.getAttribute('x1'), l.getAttribute('y1')].join()));
  }
  expect(ends).toEqual(['500,240', '500,240', '500,240']);
});

test('keeps eight averages on one spot readable', async ({ mount, page }) => {
  await mount(gridSlide({ items: EIGHT.items, rows: Array(8).fill({ x: 500, y: 500 }) }));

  await expectReadable(page, 8);
});

test('keeps three averages on one corner readable and inside', async ({ mount, page }) => {
  await mount(gridSlide({ rows: [...Array(3).fill({ x: 1000, y: 0 }), null, null] }));

  const discs = await expectReadable(page, 3);
  for (const { x, y, frame } of discs) {
    expect(x).toBeGreaterThan(frame.width / 2);
    expect(y).toBeGreaterThan(frame.height / 2);
  }
});

test('draws the same picture whatever the order of the dots', async ({ mount, page }) => {
  const dots = dotsAround(CROWD);
  const component = await mount(gridSlide({ items: EIGHT.items, rows: CROWD, dots }));
  await expect(page.getByTestId(GRID_SLIDE_TEST_IDS.dot)).toHaveCount(dots.length);
  const first = await drawing(page);

  await component.update(gridSlide({ items: EIGHT.items, rows: CROWD, dots: [...dots].reverse() }));

  expect(await drawing(page)).toBe(first);
});

test('draws the same picture in a small window, with nothing moving', async ({ mount, page }) => {
  await mount(gridSlide({ items: EIGHT.items, rows: CROWD }));
  const large = await drawing(page);

  await page.setViewportSize({ width: 320, height: 180 });

  expect(await drawing(page)).toBe(large);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('grows a dot with its count, up to a limit', async ({ mount, page }) => {
  await mount(
    gridSlide({
      rows: [{ x: 500, y: 500 }, null, null, null, null],
      dots: [
        [0, 110, 110, 1],
        [0, 210, 210, 4],
        [0, 310, 310, 1000],
      ],
    }),
  );

  const dots = page.getByTestId(GRID_SLIDE_TEST_IDS.dot);
  await expect(dots).toHaveCount(3);
  expect(await dots.evaluateAll((all) => all.map((dot) => dot.getAttribute('r')))).toEqual([
    '5',
    '10',
    '16',
  ]);
});

test('draws no disc for an idea nobody placed', async ({ mount, page }) => {
  await mount(gridSlide({ rows: [FIVE_ROWS[0], null, FIVE_ROWS[2], null, null] }));

  await expect(page.getByTestId(gridDiscTestId(0))).toBeVisible();
  await expect(page.getByTestId(gridDiscTestId(2))).toBeVisible();
  await expect(page.getByTestId(gridDiscTestId(1))).toHaveCount(0);
  await expect(page.getByTestId(gridIdeaTestId(1))).toHaveText('2Faster test runs');
});

test('reads each idea out with its place in the words of the labels', async ({ mount, page }) => {
  await mount(gridSlide());

  await expect(page.getByTestId(gridDiscTestId(0))).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(5);
  await expect(page.locator('ol')).toMatchAriaSnapshot(`
    - list:
      - listitem: "Deploy in one step: 30 of 100 from Less effort to More effort, 84 of 100 from Less value to More value"
      - listitem: /Faster test runs. 62 of 100/
      - listitem: /New-starter guide. 20 of 100/
      - listitem: /Dark mode. 40 of 100/
      - listitem: /Split the monolith. 88 of 100/
  `);
});

const NOTHING: [string, Shown][] = [
  ['with no live data', { rows: null }],
  ['before the question opens', { view: { phase: 'draft' } }],
  ['while results are hidden', { view: { roomSeesCounts: false } }],
  ['before the first answer', { view: { answered: 0 } }],
];

test('shows only the axes while hidden and before the first answer', async ({ mount, page }) => {
  const component = await mount(gridSlide());
  const marks = plot(page).locator('circle, line, text');
  await expect(page.getByTestId(gridDiscTestId(4))).toBeVisible();
  expect(await marks.count()).toBeGreaterThan(5);

  for (const [name, shown] of NOTHING) {
    await component.update(gridSlide(shown));

    await expect(marks, name).toHaveCount(0);
    await expect(plot(page), name).toBeVisible();
    await expect(page.getByText('More value', { exact: true }), name).toBeVisible();
    await expect(page.locator('li'), name).toHaveCount(5);
    await expect(page.locator('li .sr-only'), name).toHaveCount(0);
    await expect(page.getByTestId(IDS.note), name).toHaveCount(0);
  }
});

const TWO_LINES =
  'Where does each of these ideas belong when we weigh the effort it takes against the value it brings us?';

// Whether any word of the matched elements is drawn on two lines.
const cutWords = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll(async (elements) => {
    await document.fonts.ready;
    const cut: string[] = [];
    for (const element of elements) {
      const node = element.firstChild as Text;
      for (const match of node.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
        if (lines.size > 1) cut.push(match[0]);
      }
    }
    return { count: elements.length, cut };
  });

const LONG_GERMAN: Shown = {
  items: [
    'Bereitstellungsautomatisierung für alle Mannschaften gesamt',
    'Testlaufzeiten halbieren, damit Rückmeldungen früher kommen',
    'Einarbeitungsleitfaden für neue Kolleginnen und Kollegen an',
    'Dunkelmodus in allen Oberflächen der Anwendung bereitstellen',
    'Den Monolithen schrittweise in kleinere Dienste aufteilen so',
    'Besprechungsfreie Freigaben für kleine Änderungen einführen',
    'Fehlerursachenanalyse nach jedem Vorfall verbindlich machen',
    'Dokumentation gemeinsam mit dem Quelltext pflegen und prüfen',
  ],
  // Up to the 24 characters a label may have, one of them a single word of 24.
  x: ['Verschwindend wenig Mühe', 'Unverhältnismäßig teuer'],
  y: ['Kaum spürbarer Nutzen', 'Kundenzufriedenheitswert'],
  question: TWO_LINES,
};

for (const [name, shown] of [
  ['eight ideas of 60 characters', { items: EIGHT.items, x: EIGHT.x, y: EIGHT.y }],
  ['long German words and labels', LONG_GERMAN],
] as [string, Shown][]) {
  test(`keeps ${name} whole in a body 529 px high`, async ({ mount, page }) => {
    await mount(gridSlide({ question: TWO_LINES, ...shown, rows: CROWD }));

    await expect(page.locator('li')).toHaveCount(8);
    expect(await overflows(page)).toBe(0);
    const body = page.locator('.sw-body');
    // A two-line question leaves the smallest body the frame has.
    expect(await body.evaluate((b) => (b as HTMLElement).offsetHeight)).toBeLessThanOrEqual(530);
    const words = await cutWords(page, 'li > span[aria-hidden], [dir=ltr] span[dir=auto]');
    expect(words).toEqual({ count: 12, cut: [] });
  });
}

test('keeps the axes where they are on a right-to-left deck', async ({ mount, page }) => {
  const items = ['النشر بخطوة واحدة', 'تسريع تشغيل الاختبارات'];
  await mount(
    <div dir="rtl">
      {gridSlide({
        items,
        rows: [
          { x: 100, y: 200 },
          { x: 900, y: 800 },
        ],
        x: ['جهد أقل', 'جهد أكبر'],
        y: ['قيمة أقل', 'قيمة أكبر'],
      })}
    </div>,
  );

  const low = await disc(page, 0);
  const high = await disc(page, 1);
  expect(low.x).toBeLessThan(high.x);
  const at = async (text: string) => (await page.getByText(text, { exact: true }).boundingBox())!;
  expect((await at('جهد أقل')).x).toBeLessThan((await at('جهد أكبر')).x);
  // The list mirrors: it stands to the right of the grid.
  const idea = (await page.getByTestId(gridIdeaTestId(0)).boundingBox())!;
  expect(idea.x).toBeGreaterThan(low.frame.x + low.frame.width);
  expect(await overflows(page)).toBe(0);
});

// The colour of the numbers and of what they stand on, on the grid and in the list.
const inks = (page: Page) =>
  page.locator('[data-testid^=grid-slide-disc-], li > b').evaluateAll((elements) =>
    elements.map((element) => {
      // Any CSS colour, as the browser paints it, in #rrggbb.
      const hex = (colour: string) => {
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.fillStyle = colour;
        canvas.fillRect(0, 0, 1, 1);
        const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
        return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
      };
      if (element.tagName === 'B') {
        const style = getComputedStyle(element);
        return { ink: hex(style.color), ground: hex(style.backgroundColor) };
      }
      return {
        ink: hex(getComputedStyle(element.querySelector('text')!).fill),
        ground: hex(getComputedStyle(element.querySelector('circle')!).fill),
      };
    }),
  );

const EXTRAS: LookView['extras'] = [
  { name: 'extra-1', colour: '#fde047', ink: '#111827' },
  { name: 'extra-2', colour: '#14532d', ink: '#ffffff' },
  { name: 'extra-3', colour: '#f9a8d4', ink: '#111827' },
  { name: 'extra-4', colour: '#0e7490', ink: '#ffffff' },
];

test('keeps each number readable on its colour on every palette', async ({ mount, page }) => {
  const palettes = palettesJson.palettes.map((palette) => palette.name);
  expect(palettes).toContain('midnight');
  const component = await mount(gridSlide());

  for (const palette of palettes) {
    for (const extras of [[], EXTRAS]) {
      await component.update(gridSlide({ palette, look: { extras } }));
      await expect(page.getByTestId(gridDiscTestId(4))).toBeVisible();

      const found = await inks(page);

      expect(found).toHaveLength(10);
      for (const { ink, ground } of found) {
        expect(contrastRatio(ink, ground), `${palette} ${ink} on ${ground}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  }
});

// What makes each idea look as it does, on the grid and in the list.
const looksOfIdeas = async (page: Page) => {
  const found = await inks(page);
  const ringed = await page
    .locator('[data-testid^=grid-slide-disc-], li > b')
    .evaluateAll((all) => all.map((element) => element.hasAttribute('data-ringed')));
  return found.map(({ ground }, i) => `${ground} ${ringed[i]}`);
};

test('gives eight ideas eight looks, the last four with hollow dots', async ({ mount, page }) => {
  const component = await mount(gridSlide({ items: EIGHT.items, rows: CROWD }));

  for (const palette of palettesJson.palettes.map(({ name }) => name)) {
    for (const extras of [[], EXTRAS]) {
      await component.update(
        gridSlide({ items: EIGHT.items, rows: CROWD, palette, look: { extras } }),
      );
      await expect(page.getByTestId(gridDiscTestId(7))).toBeVisible();

      // The list's eight, then the grid's eight: the same looks in both.
      const looks = await looksOfIdeas(page);

      expect(looks).toHaveLength(16);
      expect(new Set(looks).size, palette).toBe(8);
    }
  }
  for (let position = 0; position < 8; position++) {
    const dot = page.getByTestId(gridDotsTestId(position)).locator('circle').first();
    const fill = await dot.evaluate((node) => getComputedStyle(node).fill);
    if (position < 4) expect(fill).not.toBe('none');
    else expect(fill).toBe('none');
  }
});

test('keeps the dots of a big room faint where they overlap', async ({ mount, page }) => {
  await mount(
    gridSlide({
      dots: [
        [0, 490, 490, 500],
        [0, 510, 490, 500],
      ],
    }),
  );

  const group = page.getByTestId(gridDotsTestId(0));
  await expect(group.locator('circle')).toHaveCount(2);
  // The group is see-through and its dots are solid, so two on top of each other are no darker than one.
  const opacity = (node: Element) => Number(getComputedStyle(node).opacity);
  expect(await group.evaluate(opacity)).toBeLessThan(0.6);
  expect(await group.locator('circle').first().evaluate(opacity)).toBe(1);
});

test('gives a light extra colour a darker edge on a white card', async ({ mount, page }) => {
  await mount(gridSlide({ look: { extras: EXTRAS } }));

  const stroke = (position: number) =>
    page
      .getByTestId(gridDotsTestId(position))
      .locator('circle')
      .first()
      .evaluate((node) => getComputedStyle(node).stroke);
  await expect(page.getByTestId(gridDiscTestId(1))).toBeVisible();
  // The second idea is yellow, the third a dark green.
  expect(await stroke(1)).not.toBe('none');
  expect(await stroke(2)).toBe('none');
});

const JAPANESE = [1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
  `${n}番目の案は次に何を作るかを決める前に利用者の声をよく聞いてその理由をチーム全体で共有することでありこれは毎週続けますそして結果を必ず振り返ります`.slice(
    0,
    60,
  ),
);

for (const [name, items] of [
  ['five ideas of 60 characters', EIGHT.items.slice(0, 5)],
  ['eight Japanese ideas of 60 characters', JAPANESE],
] as [string, string[]][]) {
  for (const [body, question, plotHeight] of [
    ['under a two-line question', TWO_LINES, 420],
    ['under a one-line question', 'Where does each idea belong?', 480],
  ] as [string, string, number][]) {
    test(`fits ${name} ${body}`, async ({ mount, page }) => {
      expect(items.every((item) => item.length === 60)).toBe(true);
      await mount(
        gridSlide({
          items,
          question,
          rows: CROWD.slice(0, items.length),
          x: ['ほとんど手間がかからないもの', 'とても大きな手間がかかるもの'],
          y: ['利用者にほとんど価値がない', '利用者にとても大きな価値'],
        }),
      );

      await expect(page.locator('li')).toHaveCount(items.length);
      await expect.poll(() => overflows(page)).toBe(0);
      expect((await plotBox(page)).height).toBe(plotHeight);
      const size = await page
        .locator('ol')
        .evaluate((list) => parseFloat(getComputedStyle(list).fontSize));
      expect(size).toBeGreaterThanOrEqual(20);
    });
  }
}

test('draws the plot as tall with no live data as when live', async ({ mount, page }) => {
  const component = await mount(gridSlide({ question: TWO_LINES }));
  expect((await plotBox(page)).height).toBe(420);

  await component.update(gridSlide({ question: TWO_LINES, rows: null }));

  expect((await plotBox(page)).height).toBe(420);
});

const moving = (page: Page) => page.evaluate(() => document.getAnimations().length);

test('fits long Japanese ideas and labels in the body, the plot with them', async ({
  mount,
  page,
}) => {
  const label = (start: string) =>
    `${start}かどうかをチーム全体で毎週話し合って決めること`.slice(0, 24);
  const x: [string, string] = [label('手間が小さい'), label('手間が大きい')];
  const y: [string, string] = [label('価値が低い'), label('価値が高い')];
  expect([...x, ...y].map((text) => text.length)).toEqual([24, 24, 24, 24]);
  await mount(gridSlide({ items: JAPANESE, rows: CROWD, question: TWO_LINES, x, y }));

  await expect(page.getByTestId(gridDiscTestId(7))).toBeVisible();
  await expect.poll(() => overflows(page)).toBe(0);
});

test('shows a disc where it stands after a round with no answers', async ({ mount, page }) => {
  const component = await mount(gridSlide());
  await expect(page.getByTestId(gridDiscTestId(0))).toBeVisible();
  await component.update(gridSlide({ view: { number: 2, answered: 0 } }));
  await expect(page.getByTestId(gridDiscTestId(0))).toHaveCount(0);

  const rows = FIVE_ROWS.map(() => ({ x: 500, y: 500 }));
  await component.update(gridSlide({ rows, view: { number: 2, answered: 1 } }));

  await expect(page.getByTestId(gridDiscTestId(0))).toBeVisible();
  expect(await moving(page)).toBe(0);
});

test('keeps no colour on the list badges in forced colours', async ({ mount, page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await mount(gridSlide({ items: EIGHT.items, rows: CROWD }));

  const badges = page.locator('li > b');
  await expect(badges).toHaveCount(8);
  const shadows = await badges.evaluateAll((all) => all.map((b) => getComputedStyle(b).boxShadow));
  // The accent is the only colour a ringed badge could keep here, in the first or the sixth's tone.
  const text = await badges.first().evaluate((b) => getComputedStyle(b).backgroundColor);
  for (const shadow of shadows.slice(4)) {
    expect(shadow).toContain(text);
    expect(shadow).not.toContain('rgb(47, 91, 234)');
  }
});

for (const [motion, animations] of [
  ['no-preference', 1],
  ['reduce', 0],
] as const) {
  test(`moves a disc to its new place with motion set to ${motion}`, async ({ mount, page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const rows: Rows = [{ x: 200, y: 200 }, null, null, null, null];
    const component = await mount(gridSlide({ rows }));
    await expect(page.getByTestId(gridDiscTestId(0))).toBeVisible();
    expect(await moving(page)).toBe(0);
    const before = await disc(page, 0);

    await component.update(gridSlide({ rows: [{ x: 800, y: 200 }, null, null, null, null] }));

    expect(await moving(page)).toBe(animations);
    await expect.poll(async () => (await disc(page, 0)).x).toBeGreaterThan(before.x + 500);
    await expect.poll(() => moving(page)).toBe(0);
  });
}

test('screenshot: five ideas', async ({ mount, page }) => {
  const component = await mount(gridSlide({ look: { extras: [] } }));
  await expect(page.getByTestId(gridDiscTestId(4))).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(component).toHaveScreenshot('grid-five.png');
});

test('screenshot: eight ideas with overlap', async ({ mount, page }) => {
  const component = await mount(
    gridSlide({ items: EIGHT.items, x: EIGHT.x, y: EIGHT.y, question: TWO_LINES, rows: CROWD }),
  );
  await expect(page.getByTestId(gridDiscTestId(7))).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(component).toHaveScreenshot('grid-eight-overlap.png');
});

test('screenshot: empty', async ({ mount, page }) => {
  const component = await mount(gridSlide({ view: { answered: 0 } }));
  await expect(plot(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(component).toHaveScreenshot('grid-empty.png');
});

test('screenshot: a dark palette', async ({ mount, page }) => {
  const component = await mount(gridSlide({ palette: 'midnight', look: { extras: EXTRAS } }));
  await expect(page.getByTestId(gridDiscTestId(4))).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(component).toHaveScreenshot('grid-midnight.png');
});
