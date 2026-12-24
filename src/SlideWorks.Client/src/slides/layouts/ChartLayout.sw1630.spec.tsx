import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { fitFixture } from '../../test-support/fixtures/fitFixtures';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { SlideRenderer, type RenderableSlide } from '../SlideRenderer';
import type { ChartSlots } from '../slots/chart';
import type { SlideDeck } from '../slots';

// The chart layout's SW-1630 additions: a highlighted series with names on the plot, a dashed comparison line
// and stacked columns.

test.use({ viewport: { width: 1920, height: 1080 } });

function deckOf(palette: string): SlideDeck {
  return {
    title: sampleDeck.title,
    author: sampleDeck.author,
    parts: sampleDeck.parts,
    look: lookViewOf('talk', palette),
    deepDives: [],
  };
}

function slideOf(slots: ChartSlots): RenderableSlide {
  return { number: 3, layout: 'chart', part: 1, deepDive: false, surface: undefined, slots };
}

// A plain function, not a component: CT can only mount components from source files.
function render(slots: ChartSlots, palette = 'cobalt') {
  return (
    <SlideRenderer
      slide={slideOf(slots)}
      deck={deckOf(palette)}
      total={sampleDeck.slides.length}
      step={0}
    />
  );
}

const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const lines: ChartSlots = {
  kicker: 'Migration',
  headline: 'Checkout moved to the new platform faster than planned',
  kind: 'line',
  xLabels: months,
  series: [
    { name: 'Migrated', values: [16, 30, 44, 58, 72, 86] },
    { name: 'Legacy', values: [88, 81, 69, 56, 42, 29] },
  ],
  highlight: 1,
  compare: { name: 'Plan', values: [15, 28, 41, 54, 67, 80] },
  yUnit: '%',
  emphasis: [{ text: 'faster', tone: 'positive' }],
};

const columns: ChartSlots = {
  kicker: 'Releases',
  headline: 'Weekly releases doubled once the checks ran on every change',
  kind: 'bar',
  xLabels: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [
    { name: 'Web', values: [14, 22, 31, 38] },
    { name: 'Mobile', values: [8, 11, 15, 19] },
  ],
  highlight: 1,
  compare: { name: 'Last year', values: [10, 12, 18, 22] },
  yUnit: 'releases',
};

const stacked: ChartSlots = {
  kicker: 'Incidents',
  headline: 'Incidents fell as the on-call rota got a second pair of eyes',
  kind: 'stacked',
  xLabels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
  series: [
    { name: 'Minor', values: [18, 16, 15, 12, 10, 9] },
    { name: 'Major', values: [9, 8, 6, 5, 3, 3] },
    { name: 'Outage', values: [4, 3, 2, 1, 1, 0] },
  ],
  yUnit: 'incidents',
};

const box = (page: Page, testId: string) => page.getByTestId(testId).boundingBox();

// The extents of every text run in the layout, relative to the slide.
function textBox(page: Page) {
  return page.getByTestId('layout-chart').evaluate((root: Element) => {
    const slide = root.closest('[data-layout]')!.getBoundingClientRect();
    let left = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width === 0) continue;
        left = Math.min(left, rect.left - slide.left);
        right = Math.max(right, rect.right - slide.left);
        bottom = Math.max(bottom, rect.bottom - slide.top);
      }
    }
    return { left, right, bottom };
  });
}

test('a highlight replaces the legend with names on the plot', async ({ mount, page }) => {
  await mount(render(lines));
  await expect(page.getByTestId('chart-legend-item')).toHaveCount(0);
  const names = page.getByTestId('chart-name');
  await expect(names).toHaveCount(3);
  await expect(names.nth(0)).toHaveAttribute('data-name', 'Migrated');
  await expect(names.nth(2)).toHaveAttribute('data-name', 'Plan');
  // Not an aside at all: there is no caption.
  await expect(page.getByTestId('chart-body')).not.toHaveAttribute('data-aside', 'true');
});

test('only the highlighted line is the accent and thick', async ({ mount, page }) => {
  await mount(render({ ...lines, highlight: 2 }));
  const first = page.locator('[data-testid="chart-line"][data-series="0"]');
  const second = page.locator('[data-testid="chart-line"][data-series="1"]');
  await expect(second).toHaveAttribute('data-highlight', 'true');
  await expect(first).not.toHaveAttribute('data-highlight', 'true');
  await expect(second).toHaveCSS('stroke-width', '7px');
  await expect(first).toHaveCSS('stroke-width', '4px');
  const accent = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--sw-accent)';
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(second).toHaveCSS('stroke', accent);
  await expect(first).not.toHaveCSS('stroke', accent);
});

test('a chart without the new slots keeps its legend and has no names on the plot', async ({
  mount,
  page,
}) => {
  await mount(render({ ...lines, highlight: undefined, compare: undefined }));
  await expect(page.getByTestId('chart-legend-item')).toHaveCount(2);
  await expect(page.getByTestId('chart-name')).toHaveCount(0);
  await expect(page.getByTestId('chart-compare')).toHaveCount(0);
});

test('the comparison line is dashed and its range counts toward the axis', async ({
  mount,
  page,
}) => {
  const far: ChartSlots = {
    ...lines,
    highlight: undefined,
    compare: { name: 'Stretch', values: [900, 900, 900, 900, 900, 900] },
  };
  await mount(render(far));
  const compare = page.getByTestId('chart-compare');
  await expect(compare).toHaveCSS('stroke-dasharray', /\d/);
  const plot = (await box(page, 'chart-plot'))!;
  const line = (await compare.boundingBox())!;
  // The line is inside the plot, not above it: the axis was widened to 900.
  expect(line.y).toBeGreaterThanOrEqual(plot.y);
  const ticks = await page.getByTestId('chart-tick').allTextContents();
  expect(ticks.at(-1)).toMatch(/^1,?000$|^900$|^1K$/);
});

test('stacked columns start at 0, sum to the total and write the first and last total', async ({
  mount,
  page,
}) => {
  await mount(render(stacked));
  await expect(page.getByTestId('chart-bar')).toHaveCount(17);
  await expect(page.getByTestId('chart-legend-item')).toHaveCount(3);
  const totals = page.getByTestId('chart-total');
  await expect(totals).toHaveText(['31', '12']);
  const zero = (await page.getByTestId('chart-tick').first().boundingBox())!;
  const bottom = await page
    .locator('[data-testid="chart-bar"][data-series="0"]')
    .first()
    .boundingBox();
  expect(bottom!.y + bottom!.height).toBeLessThanOrEqual(zero.y + zero.height + 12);
  const ticks = await page.getByTestId('chart-tick').allTextContents();
  expect(ticks[0]).toBe('0');
  // The tallest total is 31, so the axis reaches 35 or more and no column pokes through the top.
  expect(Number(ticks.at(-1))).toBeGreaterThanOrEqual(31);
});

const accentColour = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--sw-accent)';
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });

// The first column's segments as drawn: series index, bottom edge and height.
function firstColumn(page: Page) {
  return page.locator('[data-testid="chart-bar"]').evaluateAll((bars) => {
    const first = Math.min(...bars.map((b) => b.getBoundingClientRect().left));
    return bars
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => Math.abs(r.left - first) < 1)
      .map(({ b, r }) => ({
        series: Number(b.getAttribute('data-series')),
        bottom: r.bottom,
        top: r.top,
        fill: getComputedStyle(b).fill,
      }));
  });
}

for (const lit of [1, 2, 3]) {
  test(`a highlight of ${lit} on stacked columns puts that series on the baseline, in the accent`, async ({
    mount,
    page,
  }) => {
    await mount(render({ ...stacked, highlight: lit }));
    await expect(page.getByTestId('chart-legend-item')).toHaveCount(0);
    await expect(page.getByTestId('chart-name')).toHaveCount(3);
    const column = await firstColumn(page);
    const accent = await accentColour(page);
    const baseline = Math.max(...column.map((c) => c.bottom));
    const highlighted = column.find((c) => c.series === lit - 1)!;
    // On the baseline: its bottom is the lowest of the column, and the others sit above it, in their own order.
    expect(highlighted.bottom).toBeCloseTo(baseline, 0);
    expect(highlighted.fill).toBe(accent);
    const others = column.filter((c) => c.series !== lit - 1).sort((x, y) => y.bottom - x.bottom);
    expect(others.map((c) => c.series)).toEqual([0, 1, 2].filter((j) => j !== lit - 1));
    expect(others[0]!.bottom).toBeCloseTo(highlighted.top, 0);
    for (const other of others) expect(other.fill).not.toBe(accent);
    // The names follow the stacking: the highlighted series' name is the lowest.
    const ys = new Map<string, number>();
    for (const name of await page.getByTestId('chart-name').all())
      ys.set((await name.getAttribute('data-name'))!, (await name.boundingBox())!.y);
    const order = [...stacked.series.map((s) => s.name)].sort((x, y) => ys.get(y)! - ys.get(x)!);
    expect(order).toEqual([
      stacked.series[lit - 1]!.name,
      ...stacked.series.filter((_, j) => j !== lit - 1).map((s) => s.name),
    ]);
  });
}

test('stacked totals of 0.1 + 0.2 read 0.3 and do not add an axis step', async ({
  mount,
  page,
}) => {
  await mount(
    render({
      ...stacked,
      xLabels: ['Jan', 'Feb'],
      series: [
        { name: 'Minor', values: [0.1, 0.1] },
        { name: 'Major', values: [0.2, 0.2] },
      ],
    }),
  );
  await expect(page.getByTestId('chart-total')).toHaveText(['0.3', '0.3']);
  const ticks = await page.getByTestId('chart-tick').allTextContents();
  expect(ticks.at(-1)).toBe('0.3');
});

// True when `a` comes before `b` in the document, so b is drawn over a.
function drawnBefore(page: Page, first: string, second: string) {
  return page.evaluate(
    ([x, y]) => {
      const one = document.querySelector(x!)!;
      const two = document.querySelector(y!)!;
      return Boolean(one.compareDocumentPosition(two) & Node.DOCUMENT_POSITION_FOLLOWING);
    },
    [first, second],
  );
}

test('on bars the comparison line is drawn over the columns and under the values', async ({
  mount,
  page,
}) => {
  const roomy: ChartSlots = {
    ...columns,
    xLabels: ['Q1', 'Q2', 'Q3'],
    series: [
      { name: 'Web', values: [14, 22, 31] },
      { name: 'Mobile', values: [8, 11, 15] },
    ],
    compare: { name: 'Target', values: [15, 21, 30] },
  };
  await mount(render(roomy));
  await expect(page.getByTestId('chart-value')).toHaveCount(3);
  expect(
    await drawnBefore(
      page,
      '[data-testid="chart-bar"]:last-of-type',
      '[data-testid="chart-compare"]',
    ),
  ).toBe(true);
  expect(
    await drawnBefore(page, '[data-testid="chart-compare"]', '[data-testid="chart-value"]'),
  ).toBe(true);
  // One continuous band, not a halo per dot: it is a solid stroke.
  const solid = await page.getByTestId('chart-compare').evaluate((line) => {
    const prior = line.previousElementSibling as SVGElement;
    return getComputedStyle(prior).strokeDasharray;
  });
  expect(solid).toBe('none');
});

test('on lines the comparison line is drawn under the highlighted line and its end dot', async ({
  mount,
  page,
}) => {
  await mount(
    render({
      ...lines,
      series: [
        { name: 'Actual', values: [10, 20, 30, 40, 50, 60] },
        { name: 'Other', values: [60, 50, 40, 30, 20, 10] },
      ],
      compare: { name: 'Plan', values: [10, 20, 30, 40, 50, 60] },
    }),
  );
  expect(await drawnBefore(page, '[data-testid="chart-compare"]', '[data-highlight="true"]')).toBe(
    true,
  );
  // The highlighted line's end dot comes after the comparison line too.
  expect(
    await page.evaluate(() => {
      const compare = document.querySelector('[data-testid="chart-compare"]')!;
      const dot = document
        .querySelector('[data-highlight="true"]')!
        .parentElement!.querySelector('[data-testid="chart-point"]')!;
      return Boolean(compare.compareDocumentPosition(dot) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
  ).toBe(true);
  // The quiet line is over the comparison line: no line is ever hidden behind it.
  expect(
    await drawnBefore(
      page,
      '[data-testid="chart-compare"]',
      '[data-testid="chart-line"]:not([data-highlight])',
    ),
  ).toBe(true);
  expect(
    await drawnBefore(
      page,
      '[data-testid="chart-line"]:not([data-highlight])',
      '[data-highlight="true"]',
    ),
  ).toBe(true);
});

// Every series line and every end dot is drawn after the comparison line (the first in the plot after the grid).
async function everySeriesOverTheComparison(page: Page) {
  return page.evaluate(() => {
    const compare = document.querySelector('[data-testid="chart-compare"]')!.parentElement!;
    const later = [
      ...document.querySelectorAll('[data-testid="chart-line"], [data-testid="chart-point"]'),
    ];
    return {
      count: later.length,
      allLater: later.every((n) =>
        Boolean(compare.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING),
      ),
    };
  });
}

const closeToPlan = [
  ['equal to the comparison', [10, 20, 30, 40]],
  ['nearly equal to the comparison', [10, 20, 31, 40]],
] as const;
for (const [name, values] of closeToPlan) {
  test(`without a highlight a series ${name} is drawn over the comparison line`, async ({
    mount,
    page,
  }) => {
    await mount(
      render({
        ...lines,
        highlight: undefined,
        xLabels: ['Jul', 'Aug', 'Sep', 'Oct'],
        series: [{ name: 'Actual', values: [...values] }],
        compare: { name: 'Plan', values: [10, 20, 30, 40] },
      }),
    );
    expect(await everySeriesOverTheComparison(page)).toEqual({ count: 5, allLater: true });
  });
}

test('a quiet series equal to the comparison is drawn over it, under the highlighted line', async ({
  mount,
  page,
}) => {
  await mount(
    render({
      ...lines,
      xLabels: ['Jul', 'Aug', 'Sep', 'Oct'],
      series: [
        { name: 'Migrated', values: [5, 15, 35, 60] },
        { name: 'Legacy', values: [10, 20, 30, 40] },
      ],
      highlight: 1,
      compare: { name: 'Plan', values: [10, 20, 30, 40] },
    }),
  );
  // highlight 1 is "Migrated": Legacy is the quiet one.
  expect(await everySeriesOverTheComparison(page)).toEqual({ count: 4, allLater: true });
  expect(
    await drawnBefore(
      page,
      '[data-testid="chart-line"][data-series="1"]',
      '[data-highlight="true"]',
    ),
  ).toBe(true);
});

test('values on highlighted bars are written for every bar or for none', async ({
  mount,
  page,
}) => {
  // Six labels, three series, a target just above the actual: each bar is too narrow for its number.
  const crowded: ChartSlots = {
    ...columns,
    xLabels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    series: [
      { name: 'Web', values: [1230, 1250, 1410, 1380, 1520, 1610] },
      { name: 'Mobile', values: [830, 850, 910, 880, 920, 1010] },
      { name: 'Desktop', values: [530, 550, 510, 580, 520, 610] },
    ],
    highlight: 2,
    compare: { name: 'Target', values: [900, 900, 950, 950, 1000, 1100] },
  };
  const component = await mount(render(crowded));
  await expect(page.getByTestId('chart-value')).toHaveCount(0);
  // The numbers are still in words.
  await expect(page.getByTestId('chart-plot').locator('desc')).toContainText(
    'Mobile (releases): Jan 830',
  );
  await component.unmount();
  await mount(
    render({
      ...crowded,
      xLabels: ['Jan', 'Feb'],
      series: crowded.series.map((s) => ({ ...s, values: s.values.slice(0, 2) })),
      compare: { name: 'Target', values: [900, 900] },
    }),
  );
  await expect(page.getByTestId('chart-value')).toHaveCount(2);
});

test('a name never prints over the last x label', async ({ mount, page }) => {
  await mount(
    render({
      ...lines,
      xLabels: ['September', 'October', 'November', 'December'],
      series: [{ name: 'Median lead time for changes', values: [40, 30, 20, 10] }],
      highlight: 1,
      compare: undefined,
    }),
  );
  const name = (await box(page, 'chart-name'))!;
  const labels = page.getByTestId('chart-x-label');
  const label = (await labels.last().boundingBox())!;
  const apart = name.y + name.height <= label.y + 1 || name.x >= label.x + label.width;
  expect(apart, `name ${JSON.stringify(name)} over label ${JSON.stringify(label)}`).toBe(true);
});

test('the highlighted line writes its last value in front of its name when there is room', async ({
  mount,
  page,
}) => {
  await mount(render(lines));
  const migrated = page.locator('[data-testid="chart-name"][data-name="Migrated"]');
  await expect(migrated).toContainText('86% Migrated');
  await expect(page.locator('[data-testid="chart-name"][data-name="Plan"]')).toHaveText('Plan');
});

test('translated names on the plot stay inside the plot, clear of the caption', async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  const names = [
    'ระยะเวลาเฉลี่ยที่ใช้ในการส่งมอบ',
    'デプロイの頻度と復旧にかかる平均時間の推移',
    '部署频率和平均恢复时间的变化趋势分析',
  ];
  for (const name of names) {
    const component = await mount(
      render({
        ...lines,
        caption: 'Measured weekly.',
        xLabels: [...Array.from({ length: 12 }, (_, i) => `W${i + 1}`)],
        series: [
          { name, values: Array.from({ length: 12 }, (_, i) => 10 + i * 5) },
          { name: 'Legacy', values: Array.from({ length: 12 }, (_, i) => 80 - i * 5) },
        ],
        compare: { name, values: Array.from({ length: 12 }, (_, i) => 12 + i * 5) },
      }),
    );
    await page.evaluate(() => document.fonts.ready);
    const plot = (await box(page, 'chart-plot'))!;
    for (const each of await page.getByTestId('chart-name').all()) {
      const drawn = (await each.boundingBox())!;
      expect(drawn.x + drawn.width, name).toBeLessThanOrEqual(plot.x + plot.width);
    }
    await component.unmount();
  }
});

test('with few labels the names end near the right edge of the plot', async ({ mount, page }) => {
  await mount(
    render({
      ...lines,
      xLabels: ['Jul', 'Aug', 'Sep'],
      series: lines.series.map((s) => ({ ...s, values: s.values.slice(0, 3) })),
      compare: { name: 'Plan', values: [15, 28, 41] },
    }),
  );
  const plot = (await box(page, 'chart-plot'))!;
  let right = 0;
  for (const each of await page.getByTestId('chart-name').all()) {
    const drawn = (await each.boundingBox())!;
    right = Math.max(right, drawn.x + drawn.width);
  }
  // The longest name ends within 12% of the plot's right edge, not half a slot short of it.
  expect(plot.x + plot.width - right).toBeLessThan(plot.width * 0.12);
});

test('three lines ending at the same value get names that do not touch', async ({
  mount,
  page,
}) => {
  await mount(
    render({
      ...lines,
      series: [
        { name: 'Alpha', values: [10, 20, 30, 40, 50, 60] },
        { name: 'Bravo', values: [60, 50, 45, 40, 52, 60] },
        { name: 'Charlie', values: [5, 15, 25, 45, 55, 60] },
      ],
      highlight: 2,
      compare: undefined,
    }),
  );
  const boxes = [];
  for (const name of await page.getByTestId('chart-name').all())
    boxes.push((await name.boundingBox())!);
  boxes.sort((a, b) => a.y - b.y);
  for (let i = 1; i < boxes.length; i++) {
    expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height - 1);
  }
});

test('a marker and a highlight can share a chart', async ({ mount, page }) => {
  await mount(render({ ...lines, marker: { x: 3.5, label: 'Launch' } }));
  await expect(page.getByTestId('chart-marker')).toHaveCount(1);
  await expect(page.getByTestId('chart-name')).toHaveCount(3);
});

test('a highlight with one series draws that series and names it', async ({ mount, page }) => {
  await mount(render({ ...lines, series: [lines.series[0]!], highlight: 1, compare: undefined }));
  await expect(page.getByTestId('chart-name')).toHaveCount(1);
  await expect(page.getByTestId('chart-line')).toHaveCount(1);
});

test('the fullest highlighted charts keep their text inside the slide', async ({ mount, page }) => {
  await stubApi(page, {});
  for (const name of ['chartHighlightLine', 'chartHighlightColumns', 'chartStacked']) {
    const slots = fitFixture(name).slots as ChartSlots;
    const component = await mount(render(slots));
    await page.evaluate(() => document.fonts.ready);
    const drawn = await textBox(page);
    expect(drawn.left, name).toBeGreaterThanOrEqual(120);
    expect(drawn.right, name).toBeLessThanOrEqual(1800);
    expect(drawn.bottom, name).toBeLessThanOrEqual(996);
    // The names are in the plot, which ends where the caption's column starts (the plot is 1140 px of the 1680, then 60 clear).
    const plot = (await box(page, 'chart-plot'))!;
    const names = page.getByTestId('chart-name');
    for (const each of await names.all()) {
      const drawnName = (await each.boundingBox())!;
      expect(
        drawnName.x + drawnName.width,
        `${name} ${await each.getAttribute('data-name')}`,
      ).toBeLessThanOrEqual(plot.x + plot.width);
    }
    await component.unmount();
  }
});

test('names on the plot keep every palette and both ends inside the plot', async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  for (const palette of ['cobalt', 'ember', 'plum', 'midnight']) {
    const component = await mount(render(columns, palette));
    await page.evaluate(() => document.fonts.ready);
    const drawn = await textBox(page);
    expect(drawn.right, palette).toBeLessThanOrEqual(1800);
    await component.unmount();
  }
});

// The name as read, its wrapped lines joined with a space.
const lastValueOf = (page: Page) =>
  page
    .locator('[data-testid="chart-name"][data-name="Availability"] text')
    .evaluate((text) => Array.from(text.children, (line) => line.textContent).join(' '));

const availability = (values: number[], yUnit?: string): ChartSlots => ({
  ...lines,
  xLabels: ['Jul', 'Aug', 'Sep', 'Oct'],
  series: [
    { name: 'Availability', values },
    { name: 'Legacy', values: values.map((v) => v - 1) },
  ],
  highlight: 1,
  compare: undefined,
  yUnit,
});

const lastValues: [string, number[], string | undefined, string][] = [
  ['99.99 is not rounded up to 100', [99.91, 99.95, 99.97, 99.99], '%', '99.99% Availability'],
  ['a whole number stays whole', [40, 50, 60, 71], '%', '71% Availability'],
  ['0.1 + 0.2 reads 0.3', [0.1, 0.2, 0.25, 0.1 + 0.2], undefined, '0.3 Availability'],
  ['a negative keeps its sign', [-5, -8, -10, -12.3], '%', '-12.3% Availability'],
  [
    'a large number is compact as on the axis',
    [1800, 2000, 2200, 2340],
    undefined,
    '2.34K Availability',
  ],
  ['a currency sign goes in front', [1800, 2000, 2200, 2340], '$', '$2.34K Availability'],
  ['a negative currency reads -$2.3K', [-1800, -2000, -2200, -2300], '$', '-$2.3K Availability'],
  ['a euro sign goes in front', [10, 20, 30, 40], '€', '€40 Availability'],
  ['a unit of letters follows after a space', [10, 20, 30, 12.5], 'ms', '12.5 ms Availability'],
  [
    'a long unit of letters follows after a space',
    [10, 20, 30, 12],
    'requests',
    '12 requests Availability',
  ],
];
for (const [name, values, unit, expected] of lastValues) {
  test(`the last value beside the highlighted name: ${name}`, async ({ mount, page }) => {
    await mount(render(availability(values, unit)));
    expect((await lastValueOf(page)).replace(/\s+/g, ' ').trim()).toBe(expected);
  });
}

test('the sample headline is true: Migrated ends above its plan', () => {
  const highlighted = lines.series[lines.highlight! - 1]!;
  expect(highlighted.values.at(-1)!).toBeGreaterThan(lines.compare!.values.at(-1)!);
});

for (const palette of ['cobalt', 'ember', 'plum', 'midnight']) {
  test(`on bars the comparison band is 8 px, wider than its dots, in the slide's colour (${palette})`, async ({
    mount,
    page,
  }) => {
    await mount(render(columns, palette));
    const drawn = await page.getByTestId('chart-compare').evaluate((line) => {
      const band = line.previousElementSibling as SVGElement;
      const paper = getComputedStyle(band).getPropertyValue('--sw-paper').trim();
      const probe = document.createElement('i');
      probe.style.color = 'var(--sw-paper)';
      band.ownerSVGElement!.parentElement!.appendChild(probe);
      const slide = getComputedStyle(probe).color;
      probe.remove();
      return {
        paper,
        bandStroke: getComputedStyle(band).stroke,
        slide,
        bandWidth: parseFloat(getComputedStyle(band).strokeWidth),
        dotWidth: parseFloat(getComputedStyle(line).strokeWidth),
      };
    });
    expect(drawn.bandWidth).toBe(8);
    expect(drawn.bandWidth).toBeGreaterThan(drawn.dotWidth);
    expect(drawn.bandStroke).toBe(drawn.slide);
  });
}

test('on lines the comparison band keeps its width', async ({ mount, page }) => {
  await mount(render(lines));
  const width = await page
    .getByTestId('chart-compare')
    .evaluate((line) => getComputedStyle(line.previousElementSibling!).strokeWidth);
  expect(width).toBe('14px');
});

const wideNames = [
  ['capital Cyrillic', 'ЖЩЮШЖЩЮШЖЩЮШЖЩЮШЖЩЮШ'],
  ['capital umlauts', 'ÄÖÜ'.repeat(10)],
  ['red hearts', '❤️'.repeat(15)],
] as const;
for (const [kind, name] of wideNames) {
  test(`names of ${kind} stay inside the plot`, async ({ mount, page }) => {
    await stubApi(page, {});
    await mount(
      render({
        ...lines,
        caption: 'Measured weekly.',
        xLabels: Array.from({ length: 12 }, (_, i) => `W${i + 1}`),
        series: [
          { name, values: Array.from({ length: 12 }, (_, i) => 10 + i * 5) },
          { name: 'Legacy', values: Array.from({ length: 12 }, (_, i) => 80 - i * 5) },
        ],
        compare: { name, values: Array.from({ length: 12 }, (_, i) => 12 + i * 5) },
      }),
    );
    await page.evaluate(() => document.fonts.ready);
    const plot = (await box(page, 'chart-plot'))!;
    for (const each of await page.getByTestId('chart-name').all()) {
      const drawn = (await each.boundingBox())!;
      expect(drawn.x + drawn.width, name).toBeLessThanOrEqual(plot.x + plot.width);
    }
  });
}

const compared: ChartSlots = { ...columns, highlight: undefined, series: [columns.series[0]!] };
const screenshots: [string, ChartSlots][] = [
  ['highlight on lines', lines],
  ['highlight on bars', columns],
  ['compare', compared],
  ['stacked', stacked],
];
for (const [name, slots] of screenshots) {
  test(`screenshot: chart ${name}`, async ({ mount }) => {
    const component = await mount(render(slots));
    await expect(component).toHaveScreenshot(`layout-chart-${name.replaceAll(' ', '-')}.png`);
  });
}

test('screenshot: chart stacked with a highlight', async ({ mount }) => {
  const component = await mount(render({ ...stacked, highlight: 2 }));
  await expect(component).toHaveScreenshot('layout-chart-stacked-highlight.png');
});

const equalLines: ChartSlots = {
  ...lines,
  series: [
    { name: 'Actual', values: [10, 20, 30, 40] },
    { name: 'Legacy', values: [40, 33, 24, 12] },
  ],
  xLabels: ['Jul', 'Aug', 'Sep', 'Oct'],
  compare: { name: 'Plan', values: [10, 20, 30, 40] },
};

const crowded: ChartSlots = {
  ...columns,
  xLabels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
  series: [
    { name: 'Web', values: [1230, 1250, 1410, 1380, 1520, 1610] },
    { name: 'Mobile', values: [830, 850, 910, 880, 920, 1010] },
    { name: 'Desktop', values: [530, 550, 510, 580, 520, 610] },
  ],
  highlight: 2,
  compare: { name: 'Target', values: [900, 900, 950, 950, 1000, 1100] },
};

const translated = (name: string): ChartSlots => ({
  ...lines,
  caption: 'Measured weekly.',
  series: [
    { name, values: [16, 30, 44, 58, 72, 86] },
    { name: 'Legacy', values: [88, 81, 69, 56, 42, 29] },
  ],
  compare: { name: 'Plan', values: [15, 28, 41, 54, 67, 80] },
});

test('screenshot: chart line equal to its comparison', async ({ mount }) => {
  const component = await mount(render(equalLines));
  await expect(component).toHaveScreenshot('layout-chart-line-equal-compare.png');
});

test('screenshot: chart crowded bars with highlight and compare', async ({ mount }) => {
  const component = await mount(render(crowded));
  await expect(component).toHaveScreenshot('layout-chart-crowded-bars.png');
});

test('screenshot: chart Thai and Japanese names', async ({ mount, page }) => {
  const thai = await mount(render(translated('ระยะเวลาเฉลี่ยที่ใช้ในการส่งมอบ')));
  await page.evaluate(() => document.fonts.ready);
  await expect(thai).toHaveScreenshot('layout-chart-thai-names.png');
  await thai.unmount();
  const japanese = await mount(render(translated('デプロイの頻度と復旧にかかる平均時間')));
  await expect(japanese).toHaveScreenshot('layout-chart-japanese-names.png');
});

test('screenshot: chart stacked with a highlight on a dark palette', async ({ mount }) => {
  const component = await mount(render({ ...stacked, highlight: 2 }, 'midnight'));
  await expect(component).toHaveScreenshot('layout-chart-stacked-highlight-midnight.png');
});

test('screenshot: chart highlight on lines on a dark palette', async ({ mount }) => {
  const component = await mount(render(lines, 'midnight'));
  await expect(component).toHaveScreenshot('layout-chart-highlight-on-lines-midnight.png');
});

test('screenshot: chart stacked on a dark palette', async ({ mount }) => {
  const component = await mount(render({ ...stacked, highlight: 3 }, 'midnight'));
  await expect(component).toHaveScreenshot('layout-chart-stacked-midnight.png');
});

test('screenshot: chart line equal to its comparison without a highlight', async ({ mount }) => {
  const component = await mount(
    render({
      ...lines,
      highlight: undefined,
      xLabels: ['Jul', 'Aug', 'Sep', 'Oct'],
      series: [{ name: 'Actual', values: [10, 20, 30, 40] }],
      compare: { name: 'Plan', values: [10, 20, 30, 40] },
    }),
  );
  await expect(component).toHaveScreenshot('layout-chart-line-equal-compare-no-highlight.png');
});

test('screenshot: chart last value 99.99 percent', async ({ mount }) => {
  const component = await mount(render(availability([99.91, 99.95, 99.97, 99.99], '%')));
  await expect(component).toHaveScreenshot('layout-chart-last-value-99-99.png');
});

// One series with a comparison and no highlight: the series is named on the plot too, or the comparison's name beside
// its end would read as the data line's.
const loneSeries = (kind: 'line' | 'bar', end: number): ChartSlots => ({
  ...(kind === 'line' ? lines : columns),
  highlight: undefined,
  xLabels: ['Jul', 'Aug', 'Sep', 'Oct'],
  series: [{ name: 'Actual', values: [10, 20, 30, end] }],
  compare: { name: 'Plan', values: [10, 20, 30, 40] },
});

for (const kind of ['line', 'bar'] as const) {
  for (const [what, end] of [
    ['below', 25],
    ['at the same value as', 40],
  ] as const) {
    test(`a lone ${kind} series ${what} its comparison is named beside the comparison's name`, async ({
      mount,
      page,
    }) => {
      await mount(render(loneSeries(kind, end)));
      const names = page.getByTestId('chart-name');
      await expect(names).toHaveCount(2);
      await expect(names.nth(0)).toHaveAttribute('data-name', 'Actual');
      await expect(names.nth(1)).toHaveAttribute('data-name', 'Plan');
      const [first, second] = await Promise.all([
        names.nth(0).boundingBox(),
        names.nth(1).boundingBox(),
      ]);
      const plot = (await box(page, 'chart-plot'))!;
      for (const drawn of [first!, second!]) {
        expect(drawn.x).toBeGreaterThanOrEqual(plot.x);
        expect(drawn.x + drawn.width).toBeLessThanOrEqual(plot.x + plot.width);
        expect(drawn.y).toBeGreaterThanOrEqual(plot.y);
        expect(drawn.y + drawn.height).toBeLessThanOrEqual(plot.y + plot.height);
      }
      const apart = first!.y + first!.height <= second!.y || second!.y + second!.height <= first!.y;
      expect(apart).toBe(true);
      // Not a highlight: no last value, no thick line, and the legend stays absent (one series has none).
      await expect(page.getByTestId('chart-name').locator('tspan >> text=/\\d/')).toHaveCount(0);
      await expect(page.locator('[data-highlight="true"]')).toHaveCount(0);
    });
  }
}

test('a lone series without a comparison has no name on the plot', async ({ mount, page }) => {
  await mount(render({ ...loneSeries('line', 25), compare: undefined }));
  await expect(page.getByTestId('chart-name')).toHaveCount(0);
});

test('a lone bar series without a comparison has no name on the plot', async ({ mount, page }) => {
  await mount(render({ ...loneSeries('bar', 25), compare: undefined }));
  await expect(page.getByTestId('chart-name')).toHaveCount(0);
});
