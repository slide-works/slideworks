import { test, expect } from '@playwright/experimental-ct-react';
import {
  LineChartFixture,
  RepaletteableChartFixture,
  ResizableChartFixture,
} from './EChart.helpers';

test.use({ viewport: { width: 1700, height: 900 } });

for (const tone of ['light', 'dark'] as const) {
  test(`screenshot: a line chart on the base, ${tone}`, async ({ mount, page }) => {
    await mount(
      <div
        style={{
          width: 1600,
          padding: 0,
          background: tone === 'light' ? 'var(--sw-paper)' : 'var(--sw-night)',
        }}
      >
        <LineChartFixture tone={tone} />
      </div>,
    );
    const chart = page.getByTestId('echart');
    await expect(chart).toHaveAttribute('data-drawing', 'done');
    await expect(page.locator('div').first()).toHaveScreenshot(`line-${tone}.png`);
  });

  test(`draws the chart in the tokens of the ${tone} surface, with no legend and one gradient`, async ({
    mount,
    page,
  }) => {
    await mount(<LineChartFixture tone={tone} />);
    const chart = page.getByTestId('echart');
    await expect(chart).toHaveAttribute('data-drawing', 'done');
    await expect(chart).toHaveAttribute('role', 'img');
    await expect(chart).toHaveAttribute('aria-label', /71% migrated/);
    const svg = chart.locator('svg');
    await expect(svg).toHaveCount(1);
    // The area under the one highlighted line fades; nothing else is a gradient (D13).
    await expect(svg.locator('linearGradient')).toHaveCount(1);
    await expect(svg.locator('radialGradient')).toHaveCount(0);
    // Each stop is the accent with its alpha as two hex digits on the end: opaque-ish at the line, 00 at the baseline.
    const fade = await svg
      .locator('linearGradient stop')
      .evaluateAll((stops) => stops.map((stop) => stop.getAttribute('stop-color')));
    expect(fade).toHaveLength(2);
    expect(fade[0]).toMatch(/^#[0-9a-f]{6}(?!00)[0-9a-f]{2}$/i);
    expect(fade[1]).toMatch(/^#[0-9a-f]{6}00$/i);
    // The accent of the tone is the colour of the main line.
    const accent = await page.evaluate(
      (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
      tone === 'light' ? '--sw-accent' : '--sw-accent-glow',
    );
    const strokes = await svg
      .locator('path')
      .evaluateAll((paths) => paths.map((path) => path.getAttribute('stroke')?.toLowerCase()));
    expect(strokes).toContain(accent.toLowerCase());
    // No text is smaller than 22 px.
    const sizes = await svg
      .locator('text')
      .evaluateAll((texts) =>
        texts.map((text) =>
          parseFloat(text.getAttribute('font-size') ?? getComputedStyle(text).fontSize),
        ),
      );
    expect(sizes.length).toBeGreaterThan(5);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(22);
  });
}

test('a chart that is unmounted while it loads draws nothing and leaves no error', async ({
  mount,
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  // ECharts' SVG renderer makes an svg element when it starts: count them, so a chart started on a removed element shows.
  await page.evaluate(() => {
    const made: string[] = [];
    Object.assign(window, { made });
    const create = Document.prototype.createElementNS;
    Document.prototype.createElementNS = function (ns: string | null, name: string) {
      if (name === 'svg') made.push(name);
      return create.call(this, ns, name) as never;
    };
  });
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/echartsParts|echarts/, async (route) => {
    await gate;
    await route.continue();
  });
  const component = await mount(<LineChartFixture tone="light" />);
  await expect(component).toHaveAttribute('data-drawing', 'pending');
  await component.unmount();
  release();
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('echart')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { made: string[] }).made)).toEqual([]);
  expect(errors).toEqual([]);
});

test('the labels are measured in the loaded fonts, even when a font file is slow', async ({
  mount,
  page,
}) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/inter-latin-(600|700)-normal(-[\w-]+)?\.woff2?/, async (route) => {
    await gate;
    await route.continue();
  });
  await mount(<LineChartFixture tone="light" />);
  const chart = page.getByTestId('echart');
  release();
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  // "Plan" follows "80%" in Inter 600 and "Migrated" follows "71%" in Inter 700, which are 11 px narrower at 40 px.
  // Measured in a fallback font both values are equally wide and the two names start at the same x.
  const starts = await chart
    .locator('svg text')
    .evaluateAll((texts) =>
      Object.fromEntries(
        texts
          .filter((text) => ['Plan', 'Migrated'].includes(text.textContent ?? ''))
          .map((text) => [text.textContent, parseFloat(text.getAttribute('x') ?? 'NaN')]),
      ),
    );
  expect(Math.abs(starts.Plan! - starts.Migrated!)).toBeGreaterThan(5);
});

test('a font that fails to load does not stop the chart', async ({ mount, page }) => {
  await page.route(/inter-latin-(600|700)-normal(-[\w-]+)?\.woff2?/, (route) => route.abort());
  await mount(<LineChartFixture tone="light" />);
  await expect(page.getByTestId('echart')).toHaveAttribute('data-drawing', 'done');
});

test('ECharts that cannot be loaded says failed and why', async ({ mount, page }) => {
  await page.route(/echartsParts|echarts/, (route) => route.abort());
  await mount(<LineChartFixture tone="light" />);
  const chart = page.getByTestId('echart');
  await expect(chart).toHaveAttribute('data-drawing', 'failed');
  await expect(chart).toHaveAttribute('data-drawing-error', /.+/);
});

test('a new width goes back to pending and draws again; a new inline option does not', async ({
  mount,
  page,
}) => {
  await mount(<ResizableChartFixture />);
  const chart = page.getByTestId('echart');
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  const calls = () => page.evaluate(() => window.optionCalls);
  expect(await calls()).toBe(1);
  await page.getByTestId('rerender').click();
  await expect(page.getByTestId('rerender')).toHaveText('rerender 1');
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  expect(await calls()).toBe(1);
  await page.getByTestId('wider').click();
  await expect(chart.locator('svg')).toHaveAttribute('width', '1400');
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  expect(await calls()).toBe(2);
  await expect(chart.locator('svg')).toHaveCount(1);
});

test('a chart whose option cannot be built says failed and why', async ({ mount, page }) => {
  await mount(<LineChartFixture tone="light" fails />);
  const chart = page.getByTestId('echart');
  await expect(chart).toHaveAttribute('data-drawing', 'failed');
  await expect(chart).toHaveAttribute('data-drawing-error', 'the chart could not be built');
});

test('a chart follows the palette when it changes around a mounted chart', async ({
  mount,
  page,
}) => {
  await mount(<RepaletteableChartFixture />);
  const chart = page.getByTestId('echart');
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  const strokes = () =>
    chart.locator('svg path').evaluateAll((paths) => paths.map((p) => p.getAttribute('stroke')));
  expect(await strokes()).not.toContain('#6d28d9');
  await page.getByTestId('plum').click();
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  await expect.poll(strokes).toContain('#6d28d9');
  await expect(chart.locator('svg')).toHaveCount(1);
});

test('a size that changes and changes back while loading is pending, never done with no chart', async ({
  mount,
  page,
}) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/inter-cyrillic-(400|500|600|700)-normal(-[\w-]+)?\.woff2?/, async (route) => {
    await gate;
    await route.continue();
  });
  await mount(<ResizableChartFixture />);
  const chart = page.getByTestId('echart');
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  // The new text needs the held files, so the chart at 1400 is still loading when the width goes back to 1600.
  await page.getByTestId('slow').click();
  await expect(chart).toHaveAttribute('data-drawing', 'pending');
  await page.getByTestId('back').click();
  await page.waitForTimeout(300);
  await expect(chart).toHaveAttribute('data-drawing', 'pending');
  release();
  await expect(chart).toHaveAttribute('data-drawing', 'done');
  await expect(chart.locator('svg')).toHaveCount(1);
  await expect(chart.locator('svg')).toHaveAttribute('width', '1600');
});

test('the font files the label’s own letters need are waited for, not only Latin', async ({
  mount,
  page,
}) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/inter-cyrillic-(400|500|600|700)-normal(-[\w-]+)?\.woff2?/, async (route) => {
    await gate;
    await route.continue();
  });
  await mount(<LineChartFixture tone="light" planName="План" />);
  const chart = page.getByTestId('echart');
  await page.waitForTimeout(1500);
  await expect(chart).toHaveAttribute('data-drawing', 'pending');
  release();
  await expect(chart).toHaveAttribute('data-drawing', 'done');
});
