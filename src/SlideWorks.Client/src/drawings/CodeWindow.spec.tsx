import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import {
  CodeWindowDimmable,
  CodeWindowFixture,
  CodeWindowGallery,
  CodeWindowLightOnDarkSlide,
  CodeWindowOnMidnight,
  CodeWindowRepaletteable,
  CodeWindowSteps,
  CodeWindowSwitchable,
} from './CodeWindow.helpers';
import type { CodePanel } from './types';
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

test('the bar is set quietly in the code font, regular weight, and its letters are not cut', async ({
  mount,
  page,
}) => {
  await mount(
    <CodeWindowFixture
      panel={{ language: 'yaml', text: 'a: 1', file: 'deploy.yaml', label: 'Typography' }}
      tone="dark"
    />,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  for (const part of ['.code-window-file', '.code-window-label', '.code-window-language']) {
    const style = await window.locator(part).evaluate((el) => ({
      family: getComputedStyle(el).fontFamily,
      weight: getComputedStyle(el).fontWeight,
    }));
    expect(style.family, part).toContain('JetBrains Mono');
    expect(style.weight, part).toBe('400');
  }
  // The tails of p, y and g fit inside the box that clips them.
  const file = window.locator('.code-window-file');
  const box = await file.evaluate((el) => [el.scrollHeight, el.clientHeight]);
  expect(box[0]).toBeLessThanOrEqual(box[1]!);
  const size = await file.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(box[1]).toBeGreaterThanOrEqual(size * 1.3);
});

test('a file name that does not fit ends in an ellipsis and the label is never cut', async ({
  mount,
  page,
}) => {
  await mount(
    <CodeWindowFixture
      panel={{
        language: 'yaml',
        text: 'a: 1',
        file: 'a-very-long-directory-name/another-long-directory-name/deployment.production.yaml',
        label: 'After the change',
      }}
      tone="light"
      width={816}
    />,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  const file = await window
    .locator('.code-window-file')
    .evaluate((el) => [el.scrollWidth > el.clientWidth, getComputedStyle(el).textOverflow]);
  expect(file).toEqual([true, 'ellipsis']);
  const label = await window
    .locator('.code-window-label')
    .evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(label[0]).toBe(label[1]);
  await expect(window.locator('.code-window-language')).toBeVisible();
});

test('a window told to hide its language leaves it out of the bar but keeps it in its name', async ({
  mount,
  page,
}) => {
  await mount(
    <CodeWindowFixture
      panel={{ language: 'typescript', text: 'const a = 1;', label: 'Before' }}
      tone="light"
      width={400}
      hideLanguage
    />,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  await expect(window.locator('.code-window-language')).toHaveCount(0);
  await expect(window.locator('.code-window-label')).toHaveText('Before');
  await expect(window).toHaveAccessibleName(/TypeScript code/);
});

test('dimmed lines are drawn at half strength', async ({ mount, page }) => {
  await mount(<CodeWindowDimmable panel={csharp} tone="dark" />);
  await page.getByTestId('dim').click();
  const opacity = await page
    .locator('[data-line="1"]')
    .evaluate((el) => getComputedStyle(el).opacity);
  expect(opacity).toBe('0.5');
});

test('the dark window draws its marks in the dark surface’s colours', async ({ mount, page }) => {
  const panel: CodePanel = {
    language: 'typescript',
    text: 'a();\nb();\nc();',
    added: [1],
    removed: [2],
  };
  await mount(<CodeWindowFixture panel={panel} tone="dark" lit={[3]} />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  const marks = await window.evaluate((el) => {
    const read = (name: string) => getComputedStyle(el).getPropertyValue(name).trim();
    const sign = (selector: string) =>
      getComputedStyle(el.querySelector(selector)!, '::before').color;
    return {
      good: read('--code-good'),
      light: getComputedStyle(document.documentElement).getPropertyValue('--sw-good').trim(),
      plus: sign('[data-added]'),
      minus: sign('[data-removed]'),
    };
  });
  expect(marks.good).not.toBe(marks.light);
  const rgb = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
  };
  expect(marks.plus).toBe(rgb(marks.good));
  expect(marks.minus).not.toBe(marks.plus);
});

test('the accessible name says which lines are lit', async ({ mount, page }) => {
  await mount(
    <CodeWindowFixture
      panel={{ language: 'typescript', text: 'a();\nb();\nc();', added: [2] }}
      tone="light"
      lit={[2, 3]}
    />,
  );
  await expect(page.getByTestId('code-window')).toHaveAttribute('aria-label', /lit: 2, 3/);
});

test('a tone or text changed while the colours load draws the new one, never the old', async ({
  mount,
  page,
}) => {
  const release = await holdChunk(page, /csharp/);
  await mount(<CodeWindowSwitchable panel={csharp} />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'pending');
  await page.getByTestId('dark').click();
  await page.getByTestId('other').click();
  await expect(window).toHaveAttribute('data-tone', 'dark');
  release();
  await expect(window).toHaveAttribute('data-drawing', 'done');
  expect(await window.locator('.code-line').allTextContents()).toEqual(['other();']);
  const ground = await window.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(ground).toBe('rgb(1, 22, 39)');
});

test('the longest line and twelve lines fit inside the window’s padding', async ({
  mount,
  page,
}) => {
  const longest = 'x'.repeat(110);
  const text = [longest, ...Array.from({ length: 11 }, (_, i) => `line${i}();`)].join('\n');
  await mount(
    <CodeWindowFixture
      panel={{ language: 'typescript', text }}
      tone="light"
      width={1680}
      height={573}
      fontSize={24}
    />,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  const fit = await window.evaluate((el) => {
    const first = el.querySelector('.code-line')!;
    const last = [...el.querySelectorAll('.code-line')].at(-1)!;
    const range = document.createRange();
    range.selectNodeContents(first);
    return {
      textRight: range.getBoundingClientRect().right,
      windowRight: el.getBoundingClientRect().right,
      lastBottom: last.getBoundingClientRect().bottom,
      windowBottom: el.getBoundingClientRect().bottom,
    };
  });
  expect(fit.textRight).toBeLessThanOrEqual(fit.windowRight - 48 + 0.5);
  expect(fit.lastBottom).toBeLessThanOrEqual(fit.windowBottom - 48 + 0.5);
});

test('screenshot: a window on Midnight, which is dark on its normal slides', async ({
  mount,
  page,
}) => {
  const sheet = await mount(<CodeWindowOnMidnight />);
  await expect(page.locator('[data-drawing="pending"]')).toHaveCount(0);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-tone', 'dark');
  await expect(sheet).toHaveScreenshot('code-midnight.png');
});

test('a window follows the palette when it changes around a mounted window', async ({
  mount,
  page,
}) => {
  const panel: CodePanel = {
    language: 'typescript',
    text: 'a();\nb();\nc();',
    added: [1],
    removed: [2],
  };
  await mount(<CodeWindowRepaletteable panel={panel} tone="light" />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  const accent = () => window.evaluate((el) => el.style.getPropertyValue('--code-accent'));
  const before = await accent();
  await page.getByTestId('plum').click();
  await expect.poll(accent).not.toBe(before);
  expect(await accent()).toBe('#6d28d9');
});

test('a light window on a dark slide, where --sw-card is a colour-mix, is drawn', async ({
  mount,
  page,
}) => {
  await mount(<CodeWindowLightOnDarkSlide panel={{ ...csharp, added: [4] }} />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  await expect(window.locator('.code-line')).not.toHaveCount(0);
});

test('a mark colour that cannot be read leaves the window drawn and says so', async ({
  mount,
  page,
}) => {
  await mount(
    <div style={{ '--sw-good': 'color-mix(in srgb, red 50%, blue)' } as React.CSSProperties}>
      <CodeWindowFixture panel={{ ...csharp, added: [4] }} tone="light" />
    </div>,
  );
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  await expect(window).toHaveAttribute('data-marks', 'good');
  await expect(window.locator('.code-line')).not.toHaveCount(0);
});
