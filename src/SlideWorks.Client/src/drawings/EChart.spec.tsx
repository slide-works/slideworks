import { test, expect } from '@playwright/experimental-ct-react';
import { LineChartFixture } from './EChart.helpers';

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

  test(`draws the chart in the tokens of the ${tone} surface, with no legend and no gradient`, async ({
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
    await expect(svg.locator('linearGradient, radialGradient')).toHaveCount(0);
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

test('a chart that is unmounted while it loads leaves no error', async ({ mount, page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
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
  expect(errors).toEqual([]);
});

test('a chart whose option cannot be built says failed and why', async ({ mount, page }) => {
  await mount(<LineChartFixture tone="light" fails />);
  const chart = page.getByTestId('echart');
  await expect(chart).toHaveAttribute('data-drawing', 'failed');
  await expect(chart).toHaveAttribute('data-drawing-error', 'the chart could not be built');
});
