import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { lookViewOf } from '../test-support/fixtures/lookViewOf';
import { sampleDeck } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { SlideRenderer, type RenderableSlide } from './SlideRenderer';

// The finer details of the content layouts and the deep-dive slide (SW-1863, SW-1864).

test.use({ viewport: { width: 1920, height: 1080 } });

function render(layout: string, slots: object, more: { deepDive?: boolean } = {}) {
  return (
    <SlideRenderer
      slide={
        {
          number: 3,
          layout,
          part: 1,
          deepDive: false,
          slots,
          ...more,
        } as unknown as RenderableSlide
      }
      deck={{
        title: sampleDeck.title,
        author: sampleDeck.author,
        parts: sampleDeck.parts,
        look: lookViewOf('talk', 'cobalt'),
        deepDives: [],
      }}
      total={sampleDeck.slides.length}
      step={20}
    />
  );
}

async function ready(page: Page) {
  await page.evaluate(() => document.fonts.ready);
}

// A token as the browser resolves it on the slide.
const resolved = (page: Page, token: string) =>
  page.getByTestId('slide-frame').evaluate((frame, name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    frame.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, token);

const bullets = {
  kicker: 'The cost',
  headline: 'Big plans hide the risk',
  items: [{ text: 'Risk shows up late.' }],
  emphasis: [{ text: 'hide the risk', tone: 'accent' }],
};

test('a deep dive draws its pill on the kicker line, before the kicker', async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  await mount(render('bullets', bullets, { deepDive: true }));
  await ready(page);

  const kicker = page.getByTestId('bullets-kicker');
  await expect(page.getByTestId('deep-dive-pill')).toHaveCount(1);
  await expect(kicker.getByTestId('deep-dive-pill')).toBeVisible();
  // The pill stays in the content box, and the line with its margin takes the 42 px the server's fit counts.
  expect(
    await kicker.evaluate((el: HTMLElement) => ({
      pillTop: el
        .querySelector<HTMLElement>('[data-testid="deep-dive-pill"]')!
        .getBoundingClientRect().top,
      taken: el.offsetHeight + parseFloat(getComputedStyle(el).marginBottom),
    })),
  ).toEqual({ pillTop: 150, taken: 42 });
  await expect(page.getByTestId('emphasis')).toHaveCSS('color', await resolved(page, '--sw-dd'));
});

test('a deep dive with the longest kicker keeps it on one line', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(render('bullets', { ...bullets, kicker: 'W'.repeat(60) }, { deepDive: true }));
  await ready(page);

  expect(
    await page.getByTestId('bullets-kicker').evaluate((el: HTMLElement) => el.offsetHeight),
  ).toBe(31);
});

test('a deep dive with no kicker still has one pill', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(render('bullets', { ...bullets, kicker: undefined }, { deepDive: true }));

  await expect(page.getByTestId('deep-dive-pill')).toHaveCount(1);
  await expect(page.getByTestId('deep-dive-pill')).toHaveCSS('position', 'absolute');
});

const side = { label: 'Failure mode', title: 'Slice by layer', points: ['Database, then API'] };

test('compare panels keep their content height, with a 34 px icon in an 18 px row', async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  await mount(
    render('compare', {
      headline: 'The difference',
      failure: { ...side, icon: 'check' },
      success: side,
    }),
  );
  await ready(page);

  const body = (await page.getByTestId('compare-body').boundingBox())!;
  const panels = await page
    .locator('[data-panel]')
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).offsetHeight));
  expect(panels[0]).toBe(panels[1]);
  expect(panels[0]).toBeLessThan(body.height - 100);
  await expect(page.getByTestId('block-icon')).toHaveAttribute('width', '34');
  // The icon adds nothing to the row the fit counts: both titles start at the same y.
  const [one, two] = await page
    .getByTestId('compare-title')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  expect(one).toBeCloseTo(two, 0);
});

test('a statement keeps each written line on one line', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(render('statement', { statement: 'AI is not coming\nto your war room.' }));
  await ready(page);

  const lines = await page.getByTestId('statement-line').evaluateAll((els) =>
    els.map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
    }),
  );
  expect(lines).toEqual([1, 1]);
});

const card = { icon: 'check', badge: 'Owner', title: 'Watching', text: 'A named person.' };

test('card icons and badges take their colours', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(
    render('cards', {
      headline: 'Who does what',
      cards: [
        { ...card, badgeTone: 'good' },
        { ...card, tone: 'negative', fill: 'plain' },
        { ...card, tone: 'positive', fill: 'solid' },
      ],
    }),
  );

  const icons = page.getByTestId('cards-icon');
  await expect(icons.nth(0)).toHaveCSS('color', await resolved(page, '--sw-accent'));
  await expect(icons.nth(1)).toHaveCSS('color', await resolved(page, '--sw-bad'));
  await expect(icons.nth(2)).toHaveCSS('color', await resolved(page, '--sw-panel-positive-ink'));
  const badges = page.getByTestId('block-badge');
  await expect(badges.nth(0)).toHaveCSS('background-color', await resolved(page, '--sw-good-soft'));
  await expect(badges.nth(2)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(badges.nth(2)).toHaveCSS('color', await resolved(page, '--sw-panel-positive-ink'));
});

test("a quote's source says so", async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(render('quote', { quote: 'Ship it.', attribution: 'Sam', source: 'The retro, May' }));

  await expect(page.getByTestId('quote-source')).toHaveText('Source: The retro, May');
});

for (const layout of ['quote', 'big-number']) {
  test(`a source that already says so is not prefixed again, ${layout}`, async ({
    mount,
    page,
  }) => {
    await stubApi(page, {});
    await mount(
      render(layout, {
        quote: 'Ship it.',
        attribution: 'Sam',
        headline: 'Lead time',
        value: '42',
        caption: 'days',
        source: 'SOURCE: The retro, May',
      }),
    );

    await expect(page.getByTestId(`${layout}-source`)).toHaveText('SOURCE: The retro, May');
  });
}

test("a quote's source that fills one counted line stays on one with its prefix", async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  await mount(render('quote', { quote: 'Ship it.', attribution: 'Sam', source: '0'.repeat(122) }));
  await ready(page);

  const line = await page.getByTestId('quote-source').evaluate((el: HTMLElement) => ({
    height: el.offsetHeight,
    width: el.getBoundingClientRect().width,
  }));
  expect(line.height).toBe(27);
  // Wider than the 1480 px the server counts: the prefix is what needs the room.
  expect(line.width).toBeGreaterThan(1480);
});

test('a highlighted row and revealed answers are bold', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(
    render('table', {
      headline: 'Slices',
      columns: ['Size', 'Review'],
      rows: [
        ['One quarter', 'Days'],
        ['One day', 'Minutes'],
      ],
      highlightRow: 2,
      reveal: 'strike-and-answer',
    }),
  );

  const cells = page.getByTestId('table-cell');
  await expect(cells.nth(0)).toHaveCSS('font-weight', '400');
  await expect(cells.nth(1)).toHaveCSS('font-weight', '700');
  await expect(cells.nth(2)).toHaveCSS('font-weight', '700');
  await expect(cells.nth(2)).toHaveCSS(
    'background-color',
    await resolved(page, '--sw-accent-light'),
  );
});

test('bars before the marker are lighter', async ({ mount, page }) => {
  await stubApi(page, {});
  await mount(
    render('chart', {
      headline: 'Lead time fell',
      kind: 'bar',
      xLabels: ['Jan', 'Feb', 'Mar', 'Apr'],
      series: [{ name: 'Weeks', values: [11, 10, 5, 3] }],
      marker: { x: 2.5, label: 'Flags on' },
    }),
  );

  const bars = page.getByTestId('chart-bar');
  const fills = await bars.evaluateAll((els) => els.map((el) => getComputedStyle(el).fill));
  expect(fills[1]).not.toBe(fills[2]);
  expect(fills[0]).toBe(fills[1]);
  expect(fills[2]).toBe(fills[3]);
  await expect(bars.nth(1)).toHaveAttribute('data-before', 'true');
});
