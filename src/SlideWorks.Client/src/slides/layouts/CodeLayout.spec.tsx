import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { lineHeightRatio, windowBar } from '../../drawings/codeFit';
import { fitFixture } from '../../test-support/fixtures/fitFixtures';
import type { CodeSlots } from '../slots/code';
import { beforeAfter, focused, harbour, withCallout } from './CodeLayout.samples';
import {
  CodeSlideFixture,
  MeasuredCodeSlideFixture,
  TwentyCodeSlidesFixture,
} from './CodeLayout.helpers';

test.use({ viewport: { width: 1920, height: 1080 } });

const lit = (page: Page) => page.locator('[data-lit]');
const dimmed = (page: Page) => page.locator('[data-dim]');
const litLines = (page: Page) =>
  lit(page).evaluateAll((lines) => lines.map((line) => Number(line.getAttribute('data-line'))));

test('the code layout mounts and draws the code in a window', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={harbour} />);
  await expect(page.getByTestId('layout-code')).toBeVisible();
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page.locator('.code-line')).toHaveCount(9);
});

// The state table of the brief: each row, each column.
test('no focus: every line is bright at every step', async ({ mount, page }) => {
  const component = await mount(<CodeSlideFixture slots={harbour} step={0} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  for (const step of [0, 1, 2, 3]) {
    await component.update(<CodeSlideFixture slots={harbour} step={step} />);
    await expect(lit(page)).toHaveCount(0);
    await expect(dimmed(page)).toHaveCount(0);
  }
});

test('reveal all: the focus is lit and the rest dim at step 0', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={{ ...focused, reveal: 'all' }} step={0} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
  await expect(dimmed(page)).toHaveCount(5);
});

test('one-by-one: step 0 has every line bright', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={focused} step={0} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(lit(page)).toHaveCount(0);
  await expect(dimmed(page)).toHaveCount(0);
});

test('one-by-one: step 1 lights the first focus only', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={focused} step={1} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4]);
  await expect(dimmed(page)).toHaveCount(7);
});

test('one-by-one: the last step lights every focus', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={focused} step={2} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
});

test('going back a step dims what the step lit', async ({ mount, page }) => {
  const component = await mount(<CodeSlideFixture slots={focused} step={2} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
  await component.update(<CodeSlideFixture slots={focused} step={1} />);
  expect(await litLines(page)).toEqual([3, 4]);
  await component.update(<CodeSlideFixture slots={focused} step={0} />);
  await expect(lit(page)).toHaveCount(0);
});

test('two focus ranges that overlap light each line once', async ({ mount, page }) => {
  const overlapping: CodeSlots = {
    ...focused,
    focus: [
      { from: 2, to: 5 },
      { from: 4, to: 7 },
    ],
  };
  await mount(<CodeSlideFixture slots={overlapping} step={2} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([2, 3, 4, 5, 6, 7]);
  await expect(page.getByTestId('code-focus')).toHaveText('Lines 2 to 7');
});

test('a reveal last callout shows only on the last step', async ({ mount, page }) => {
  const slots: CodeSlots = {
    ...focused,
    callout: { tone: 'info', text: 'Both reads are cached.', reveal: 'last' },
  };
  const component = await mount(<CodeSlideFixture slots={slots} step={0} />);
  const callout = page.getByTestId('body-callout');
  await expect(callout.locator('[data-revealed]')).toHaveAttribute('data-revealed', 'false');
  await component.update(<CodeSlideFixture slots={slots} step={2} />);
  await expect(callout.locator('[data-revealed]')).toHaveAttribute('data-revealed', 'false');
  await component.update(<CodeSlideFixture slots={slots} step={3} />);
  await expect(callout.locator('[data-revealed]')).toHaveAttribute('data-revealed', 'true');
  // The callout's step changes no line.
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
});

test('a step past the last focus lights every focus and shows the callout', async ({
  mount,
  page,
}) => {
  const slots: CodeSlots = {
    ...focused,
    callout: { tone: 'info', text: 'Both reads are cached.', reveal: 'last' },
  };
  await mount(<CodeSlideFixture slots={slots} step={3} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
  await expect(page.getByTestId('body-callout')).toContainText('Both reads are cached.');
});

test('the window is as tall as its code, at the top of the body, on every slide', async ({
  mount,
  page,
}) => {
  const component = await mount(<CodeSlideFixture slots={harbour} />);
  const window = page.getByTestId('code-window');
  const body = page.getByTestId('code-body');
  const first = await window.boundingBox();
  const bodyBox = await body.boundingBox();
  // The bar and padding + lines x line height x type size, as codeFit has them.
  const size = await window.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(first!.height).toBeCloseTo(windowBar + 9 * lineHeightRatio * size, 1);
  expect(first!.y).toBeCloseTo(bodyBox!.y, 1);
  await component.update(<CodeSlideFixture slots={{ ...harbour, code: beforeAfter.code }} />);
  const second = await window.boundingBox();
  expect(second!.y).toBeCloseTo(first!.y, 1);
});

test('before and after draws two windows of one height and one size', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={beforeAfter} />);
  const windows = page.getByTestId('code-window');
  await expect(windows).toHaveCount(2);
  const [a, b] = await windows.evaluateAll((all) =>
    all.map((w) => ({
      size: getComputedStyle(w).fontSize,
      height: w.getBoundingClientRect().height,
    })),
  );
  expect(a).toEqual(b);
  await expect(page.locator('[data-added]')).toHaveCount(2);
  await expect(page.locator('[data-removed]')).toHaveCount(2);
});

test('the code is read once: the window is hidden from a screen reader, a pre reads it in order', async ({
  mount,
  page,
}) => {
  await mount(<CodeSlideFixture slots={focused} step={1} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(
    page.getByTestId('code-window').locator('xpath=ancestor::*[@aria-hidden="true"]'),
  ).toHaveCount(1);
  const words = page.getByTestId('code-text');
  await expect(words).toHaveAttribute('aria-label', 'RateService.cs, C# code');
  await expect(words).toHaveText(harbour.code.text);
  await expect(page.getByTestId('code-focus')).toHaveText('Lines 3 to 4');
});

test('the live line is there and empty from step 0, and only its text changes', async ({
  mount,
  page,
}) => {
  const component = await mount(<CodeSlideFixture slots={focused} step={0} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  const live = page.getByTestId('code-focus');
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await expect(live).toHaveText('');
  // Mark the node: a new node would not carry the mark.
  await live.evaluate((node) => node.setAttribute('data-same-node', ''));
  await component.update(<CodeSlideFixture slots={focused} step={1} />);
  await expect(live).toHaveText('Lines 3 to 4');
  await component.update(<CodeSlideFixture slots={focused} step={2} />);
  await expect(live).toHaveText('Lines 3 to 4, lines 6 to 7');
  await component.update(<CodeSlideFixture slots={focused} step={0} />);
  await expect(live).toHaveText('');
  await expect(page.locator('[data-same-node]')).toHaveCount(1);
  await expect(page.getByTestId('code-focus')).toHaveAttribute('data-same-node', '');
});

test('a slide with no focus has no live line', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={harbour} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page.getByTestId('code-focus')).toHaveCount(0);
});

test('added and removed lines are said in the words of each panel', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={beforeAfter} />);
  await expect(page.locator('[data-drawing="done"]')).toHaveCount(2);
  await expect(page.getByRole('group', { name: 'Before, C# code, removed: 3, 4' })).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'After, C# code, added: 3, 4' })).toHaveCount(1);
});

test('the fullest accepted slides stay on the slide, single and before and after', async ({
  mount,
  page,
}) => {
  for (const name of ['codeSingle', 'codeBeforeAfter'] as const) {
    const slots = fitFixture(name).slots as CodeSlots;
    const component = await mount(<MeasuredCodeSlideFixture slots={slots} />);
    await expect(component).toHaveAttribute('data-findings', /.+/);
    const found = JSON.parse((await component.getAttribute('data-findings'))!) as {
      rule: string;
    }[];
    expect(found.filter((f) => f.rule === 'overflow')).toEqual([]);
    const body = await page.getByTestId('code-body').boundingBox();
    const box = await page.getByTestId('code-panel').boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(body!.y + 620 + 1);
    await component.unmount();
  }
});

test('a headline in Thai draws', async ({ mount, page }) => {
  await mount(
    <CodeSlideFixture slots={{ ...harbour, headline: 'อ่านแคชก่อนถามซัพพลายเออร์เสมอ' }} />,
  );
  await expect(page.getByTestId('code-headline')).toContainText('อ่านแคช');
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
});

for (const [name, palette] of [
  ['light', 'cobalt'],
  ['dark', 'cobalt'],
  ['midnight', 'midnight'],
] as const) {
  test(`text contrast passes for lit lines: ${name}`, async ({ mount }) => {
    const component = await mount(
      <MeasuredCodeSlideFixture
        slots={{ ...focused, reveal: 'all' }}
        palette={palette}
        surface={name === 'dark' ? 'dark' : undefined}
      />,
    );
    await expect(component).toHaveAttribute('data-findings', /.+/);
    const found = JSON.parse((await component.getAttribute('data-findings'))!) as {
      rule: string;
    }[];
    expect(found.filter((f) => f.rule === 'lowContrast')).toEqual([]);
  });
}

// Every rule of the checks, not only overflow and contrast: the hidden screen reader text must not be measured as
// small type.
for (const [name, slots, surface] of [
  ['single', harbour, undefined],
  ['dark', harbour, 'dark'],
  ['before and after', beforeAfter, undefined],
  ['focus', { ...focused, reveal: 'all' }, undefined],
  ['callout', withCallout, undefined],
] as const) {
  test(`an ordinary code slide has no findings of any kind: ${name}`, async ({ mount }) => {
    const component = await mount(
      <MeasuredCodeSlideFixture slots={slots} step={1} surface={surface} />,
    );
    await expect(component).toHaveAttribute('data-findings', /.+/);
    expect(JSON.parse((await component.getAttribute('data-findings'))!)).toEqual([]);
  });
}

test('the window follows how dark the ground really is: Midnight gets the dark window', async ({
  mount,
  page,
}) => {
  await mount(<CodeSlideFixture slots={harbour} palette="midnight" />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-tone', 'dark');
});

test('a dark surface gets the dark window, a light one the light window', async ({
  mount,
  page,
}) => {
  const component = await mount(<CodeSlideFixture slots={harbour} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-tone', 'light');
  await component.update(<CodeSlideFixture slots={harbour} surface="dark" />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-tone', 'dark');
});

test('a bad value in a token the layout does not use cannot take the slide down', async ({
  mount,
  page,
}) => {
  const component = await mount(<CodeSlideFixture slots={harbour} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  // --sw-warn is not hex here; the window never uses it. The next render reads the tone again.
  await page
    .getByTestId('slide-frame')
    .evaluate((frame) => frame.style.setProperty('--sw-warn', 'rgb(200, 100, 0)'));
  await component.update(<CodeSlideFixture slots={focused} step={1} />);
  await expect(page.getByTestId('code-focus')).toHaveText('Lines 3 to 4');
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-tone', 'light');
});

test('Shiki that fails to load: the code is readable and the page is ready', async ({
  mount,
  page,
}) => {
  await page.route(/csharp/, (route) => route.abort());
  await mount(<CodeSlideFixture slots={harbour} />);
  const window = page.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'failed');
  await expect(page.locator('[data-drawing="pending"]')).toHaveCount(0);
  await expect(page.locator('.code-line').first()).toHaveText(
    'public async Task<Rate> GetRateAsync(int hotelId, Stay stay)',
  );
});

test('twenty slides ask for each Shiki chunk once and all end done', async ({ mount, page }) => {
  const asked: string[] = [];
  let hit = 0;
  await page.route(/(csharp|one-light|night-owl)[^/]*\.js/, async (route) => {
    hit += 1;
    asked.push(route.request().url());
    await route.continue();
  });
  await mount(<TwentyCodeSlidesFixture count={20} />);
  await expect(page.locator('[data-drawing="done"]')).toHaveCount(20);
  expect(hit).toBeGreaterThan(0);
  expect(new Set(asked).size).toBe(asked.length);
});

test('twenty slides end failed together when Shiki cannot load', async ({ mount, page }) => {
  let hit = 0;
  await page.route(/csharp/, (route) => {
    hit += 1;
    return route.abort();
  });
  await mount(<TwentyCodeSlidesFixture count={20} />);
  await expect(page.locator('[data-drawing="failed"]')).toHaveCount(20);
  expect(hit).toBeGreaterThan(0);
});

const shot = (name: string) => `code-layout-${name}.png`;

test('screenshot: light', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={harbour} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page).toHaveScreenshot(shot('light'));
});

test('screenshot: dark', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={harbour} surface="dark" />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page).toHaveScreenshot(shot('dark'));
});

test('screenshot: midnight', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={harbour} palette="midnight" />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page).toHaveScreenshot(shot('midnight'));
});

test('screenshot: focus at step 1', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={focused} step={1} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page).toHaveScreenshot(shot('focus-step-1'));
});

test('screenshot: before and after', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={beforeAfter} />);
  await expect(page.locator('[data-drawing="done"]')).toHaveCount(2);
  await expect(page).toHaveScreenshot(shot('before-after'));
});

test('screenshot: callout', async ({ mount, page }) => {
  await mount(<CodeSlideFixture slots={withCallout} />);
  await expect(page.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  await expect(page).toHaveScreenshot(shot('callout'));
});
