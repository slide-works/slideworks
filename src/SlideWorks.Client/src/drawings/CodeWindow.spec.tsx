import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import {
  CodeWindowDimmable,
  CodeWindowFixture,
  CodeWindowGallery,
  CodeWindowSteps,
} from './CodeWindow.helpers';
import { SAMPLES } from './CodeWindow.samples';

test.use({ viewport: { width: 1980, height: 1400 } });

const csharp = SAMPLES.csharp!;

// The top and height of every line, in page pixels.
const linePositions = (window: Locator) =>
  window.locator('.code-line').evaluateAll((lines) =>
    lines.map((line) => {
      const box = line.getBoundingClientRect();
      return [box.left, box.top, box.width, box.height];
    }),
  );

// Holds back the chunk of a language until `release` is called, so a test can look at the window while it waits.
async function holdChunk(page: Page, language: RegExp) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(language, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

for (const tone of ['light', 'dark'] as const) {
  test(`screenshot: code windows in five languages, ${tone}`, async ({ mount, page }) => {
    const sheet = await mount(<CodeWindowGallery tone={tone} />);
    await expect(page.locator('[data-drawing="pending"]')).toHaveCount(0);
    await expect(sheet.locator('[data-drawing="done"]')).toHaveCount(5);
    await expect(sheet).toHaveScreenshot(`code-windows-${tone}.png`);
  });

  test(`screenshot: before and after, and a lit step, ${tone}`, async ({ mount, page }) => {
    const sheet = await mount(<CodeWindowSteps tone={tone} />);
    await expect(page.locator('[data-drawing="pending"]')).toHaveCount(0);
    await expect(sheet).toHaveScreenshot(`code-steps-${tone}.png`);
  });

  test(`draws every sample as the text it was given, ${tone}`, async ({ mount, page }) => {
    await mount(<CodeWindowGallery tone={tone} />);
    await expect(page.locator('[data-drawing="done"]')).toHaveCount(5);
    for (const panel of Object.values(SAMPLES)) {
      const window = page.locator('.code-window', { hasText: panel.file! });
      const lines = await window.locator('.code-line').allTextContents();
      expect(lines).toEqual(panel.text.split('\n'));
    }
  });
}

test('colours arrive without moving a line', async ({ mount, page }) => {
  const release = await holdChunk(page, /csharp/);
  await mount(<CodeWindowFixture panel={csharp} tone="light" />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'pending');
  const before = await linePositions(window);
  const plainColours = await window
    .locator('.code-line > span')
    .evaluateAll((spans) => spans.map((span) => getComputedStyle(span).color));
  expect(new Set(plainColours).size).toBe(1);

  release();
  await expect(window).toHaveAttribute('data-drawing', 'done');
  expect(await linePositions(window)).toEqual(before);
  const colours = await window
    .locator('.code-line > span')
    .evaluateAll((spans) => spans.map((span) => getComputedStyle(span).color));
  expect(new Set(colours).size).toBeGreaterThan(3);
});

test('a language that fails to load is drawn uncoloured, and says failed', async ({
  mount,
  page,
}) => {
  await page.route(/rust/, (route) => route.abort());
  await mount(
    <CodeWindowFixture
      panel={{ language: 'rust', text: 'fn main() {\n    run();\n}' }}
      tone="dark"
    />,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'failed');
  // The code is readable, so the slide still renders: data-drawing-error would reject the whole render.
  await expect(window).not.toHaveAttribute('data-drawing-error');
  expect(await window.locator('.code-line').allTextContents()).toEqual([
    'fn main() {',
    '    run();',
    '}',
  ]);
  const colours = await window
    .locator('.code-line > span')
    .evaluateAll((spans) => spans.map((span) => getComputedStyle(span).color));
  expect(new Set(colours).size).toBe(1);
});

test('a line of markup stays text', async ({ mount, page }) => {
  const text = '</span><img src="x" onerror="boom()">';
  await mount(<CodeWindowFixture panel={{ language: 'html', text }} tone="light" />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  await expect(window.locator('img')).toHaveCount(0);
  await expect(window.locator('.code-line')).toHaveText(text);
});

test('an empty line keeps its height', async ({ mount, page }) => {
  await mount(
    <CodeWindowFixture panel={{ language: 'typescript', text: 'a();\n\n\nb();' }} tone="light" />,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  const heights = (await linePositions(window)).map(([, , , height]) => height);
  expect(heights).toHaveLength(4);
  expect(new Set(heights).size).toBe(1);
  expect(heights[0]).toBeCloseTo(26 * 1.6, 1);
});

test('a line that is added and lit is both, and is not dimmed', async ({ mount, page }) => {
  await mount(
    <CodeWindowFixture
      panel={{ language: 'typescript', text: 'a();\nb();\nc();', added: [2] }}
      tone="light"
      lit={[2]}
      dim
    />,
  );
  const window = page.getByTestId('code-window');
  const line = window.locator('[data-line="2"]');
  await expect(line).toHaveAttribute('data-added', '');
  await expect(line).toHaveAttribute('data-lit', '');
  await expect(line).not.toHaveAttribute('data-dim', '');
  await expect(window.locator('[data-line="1"]')).toHaveAttribute('data-dim', '');
  await expect(window).toHaveAttribute('aria-label', /added: 2/);
});

test('dimmed lines keep their place', async ({ mount, page }) => {
  await mount(<CodeWindowDimmable panel={csharp} tone="dark" />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  const bright = await linePositions(window);
  await page.getByTestId('dim').click();
  await expect(window.locator('[data-dim]')).toHaveCount(bright.length - 1);
  expect(await linePositions(window)).toEqual(bright);
});

test('the code is set in JetBrains Mono, and its bar is readable', async ({ mount, page }) => {
  await mount(<CodeWindowFixture panel={csharp} tone="light" />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  expect(await page.evaluate(() => document.fonts.check('500 16px "JetBrains Mono"'))).toBe(true);
  const family = await window
    .locator('.code-line')
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family).toContain('JetBrains Mono');
  const bar = await window
    .locator('.code-window-language')
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(bar).toBeGreaterThanOrEqual(22);
  await expect(window.locator('.code-window-language')).toHaveText('C#');
});
