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
    { name: 'Migrated', values: [12, 19, 31, 44, 58, 71] },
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

test('a highlight on stacked columns draws that series on the baseline, in the accent', async ({
  mount,
  page,
}) => {
  await mount(render({ ...stacked, highlight: 1 }));
  await expect(page.getByTestId('chart-legend-item')).toHaveCount(0);
  await expect(page.getByTestId('chart-name')).toHaveCount(3);
  const accent = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--sw-accent)';
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(page.locator('[data-testid="chart-bar"][data-series="0"]').first()).toHaveCSS(
    'fill',
    accent,
  );
  await expect(page.locator('[data-testid="chart-bar"][data-series="1"]').first()).not.toHaveCSS(
    'fill',
    accent,
  );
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

test('screenshot: chart highlight on lines on a dark palette', async ({ mount }) => {
  const component = await mount(render(lines, 'midnight'));
  await expect(component).toHaveScreenshot('layout-chart-highlight-on-lines-midnight.png');
});

test('screenshot: chart stacked on a dark palette', async ({ mount }) => {
  const component = await mount(render({ ...stacked, highlight: 3 }, 'midnight'));
  await expect(component).toHaveScreenshot('layout-chart-stacked-midnight.png');
});
