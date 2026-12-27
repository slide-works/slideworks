import { test, expect } from '@playwright/experimental-ct-react';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { SlideFrame } from '../SlideFrame';
import { cardFitFixture } from '../layouts/CardLayouts.fixtures';
import type { Emphasis } from '../slots/blocks';
import { SlideHeading } from './SlideHeading';

// The shared kicker and headline, inside the real frame with a body under it.

test.use({ viewport: { width: 1920, height: 1080 } });

const TWO_LINES = 'Every slip we had last year started as a big batch that nobody could ship';

function slide(kicker: string | undefined, headline: string, emphasis?: Emphasis[]) {
  return (
    <SlideFrame
      layout="rules"
      surface="light"
      part={1}
      parts={['One', 'Two']}
      number={2}
      total={9}
      deckTitle="Deck"
      author="Sam Rivera"
      look={lookViewOf('talk', 'cobalt')}
      deepDive={false}
      titleStamp={null}
    >
      <div data-testid="layout-rules" className="sw-layout">
        <SlideHeading layout="rules" kicker={kicker} headline={headline} emphasis={emphasis} />
        <div data-testid="body" className="sw-body" />
      </div>
    </SlideFrame>
  );
}

async function top(page: import('playwright/test').Page, testId: string) {
  const frame = await page.getByTestId('slide-frame').boundingBox();
  const box = await page.getByTestId(testId).boundingBox();
  return { top: box!.y - frame!.y, height: box!.height };
}

test('the body starts at y = 376 under a kicker and a two-line headline', async ({
  mount,
  page,
}) => {
  await mount(slide('The pattern', TWO_LINES));
  await page.evaluate(() => document.fonts.ready);

  await expect(page.getByTestId('rules-kicker')).toHaveText('The pattern');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(TWO_LINES);
  const kicker = await top(page, 'rules-kicker');
  const headline = await top(page, 'rules-headline');
  const body = await top(page, 'body');
  expect(kicker.top).toBe(150);
  expect(kicker.height).toBe(32);
  expect(headline.top).toBe(192);
  // Two 64 px lines at a 1.08 line height: 138.24 px.
  expect(headline.height).toBeCloseTo(2 * 64 * 1.08, 0);
  expect(body.top).toBeCloseTo(376, 0);
});

test('without a kicker the headline starts at the content box top', async ({ mount, page }) => {
  await mount(slide(undefined, 'One line'));
  await expect(page.getByTestId('rules-kicker')).toHaveCount(0);
  const headline = await top(page, 'rules-headline');
  expect(headline.top).toBe(150);
  expect(headline.height).toBeCloseTo(64 * 1.08, 0);
  expect((await top(page, 'body')).top).toBeCloseTo(150 + 69.12 + 46, 0);
});

// The longest headlines the limits accept (80 characters, the max fixtures'),
// in Title Case and in wide letters (capitals and M and W). SlideFit budgets
// every content body from y = 376, under a kicker and at most two headline
// lines, so each must still take exactly two.
for (const [kind, name] of [
  ['title case', 'numberedCardsTitleCase'],
  ['wide', 'numberedCardsWide'],
] as const) {
  test(`an 80-character ${kind} headline takes two lines and the body starts at y = 376`, async ({
    mount,
    page,
  }) => {
    const { kicker, headline: text } = cardFitFixture(name).slots;
    expect(text).toHaveLength(80);
    await mount(slide(kicker, text));
    await page.evaluate(() => document.fonts.ready);

    await expect(page.getByRole('heading', { level: 2 })).toHaveText(text);
    const headline = await top(page, 'rules-headline');
    expect(headline.top).toBe(192);
    expect(headline.height).toBeCloseTo(2 * 64 * 1.08, 0);
    expect((await top(page, 'body')).top).toBeCloseTo(376, 0);
  });
}

// The server (HeadingRules) accepts a headline that takes two lines at 48 px in 1560 px: 82 capital
// As in one word, 62 Ws (1.87 each, 31 a line; 63 are refused), or 100 characters of lowercase prose. The client shrinks it from 64 px to fit two
// lines, so neither takes a third, and the body starts no lower than under a two-line headline.
for (const [kind, text] of [
  ['82 capital As', 'A'.repeat(82)],
  ['62 capital Ws', 'W'.repeat(62)],
  [
    'a hundred lowercase characters',
    'every slip we had last year began as a big batch that nobody could ship, so we cut every batch down.',
  ],
] as const) {
  test(`${kind} as the headline take at most two lines and the body starts by y = 376`, async ({
    mount,
    page,
  }) => {
    await mount(slide('The pattern', text));
    await page.evaluate(() => document.fonts.ready);

    const headline = await top(page, 'rules-headline');
    const size = await page
      .getByTestId('rules-headline')
      .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    expect(size).toBeGreaterThanOrEqual(48);
    expect(size).toBeLessThanOrEqual(64);
    expect(headline.height / (size * 1.08)).toBeLessThan(2.05);
    const body = await top(page, 'body');
    expect(body.top).toBeLessThanOrEqual(376.5);
    expect(body.top).toBeCloseTo(192 + headline.height + 46, 0);
  });
}

test('a 60-character kicker of wide capitals shrinks to one row inside x 1800', async ({
  mount,
  page,
}) => {
  await mount(slide('W'.repeat(60), 'One line'));
  await page.evaluate(() => document.fonts.ready);

  const frame = (await page.getByTestId('slide-frame').boundingBox())!;
  const kicker = (await page.getByTestId('rules-kicker').boundingBox())!;
  const size = await page
    .getByTestId('rules-kicker')
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(20);
  expect(size).toBeLessThan(32);
  expect(kicker.height).toBe(size);
  expect((await top(page, 'rules-headline')).top).toBe(192);
  expect(kicker.x + kicker.width - frame.x).toBeLessThanOrEqual(1800);
  // The box is the block, not the text: the drawn text must not spill out of it either.
  const drawn = await page.getByTestId('rules-kicker').evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const box = element.getBoundingClientRect();
    return {
      fits: element.scrollWidth <= element.clientWidth,
      textRight: range.getBoundingClientRect().right,
      boxRight: box.right,
    };
  });
  expect(drawn.fits).toBe(true);
  expect(drawn.textRight).toBeLessThanOrEqual(drawn.boxRight + 0.5);
  expect(drawn.textRight - frame.x).toBeLessThanOrEqual(1800.5);
});

test('headline emphasis carries its tone', async ({ mount, page }) => {
  await mount(
    slide('The pattern', TWO_LINES, [
      { text: 'big batch', tone: 'negative' },
      { text: 'Every slip', tone: 'accent', in: 'headline' },
    ]),
  );
  await page.evaluate(() => document.fonts.ready);

  // The heading's text is the headline itself, with the phrases inside it.
  const heading = page.getByRole('heading', { level: 2 });
  await expect(heading).toHaveText(TWO_LINES);
  const phrases = page.getByTestId('rules-headline').getByTestId('emphasis');
  await expect(phrases).toHaveText(['Every slip', 'big batch']);
  await expect(phrases.nth(0)).toHaveAttribute('data-tone', 'accent');
  await expect(phrases.nth(0)).toHaveCSS('color', 'rgb(47, 91, 234)');
  await expect(phrases.nth(1)).toHaveAttribute('data-tone', 'negative');
  await expect(phrases.nth(1)).toHaveCSS('color', 'rgb(220, 38, 38)');
  // The rest of the headline keeps the slide's ink, and the phrase the headline's weight.
  await expect(heading).not.toHaveCSS('color', 'rgb(47, 91, 234)');
  await expect(phrases.nth(0)).toHaveCSS('font-weight', '800');
  await expect(phrases.nth(0)).toHaveCSS('font-style', 'normal');

  // Emphasis moves nothing: the same two lines, and the body where it was.
  const headline = await top(page, 'rules-headline');
  expect(headline.top).toBe(192);
  expect(headline.height).toBeCloseTo(2 * 64 * 1.08, 0);
  expect((await top(page, 'body')).top).toBeCloseTo(376, 0);
});

test('without emphasis the headline holds only its text', async ({ mount, page }) => {
  await mount(slide('The pattern', 'Ship <b>small</b> batches'));
  const headline = page.getByTestId('rules-headline');
  await expect(headline).toHaveText('Ship <b>small</b> batches');
  await expect(headline.locator('*')).toHaveCount(0);
  expect(await headline.evaluate((element) => element.childNodes.length)).toBe(1);
});

test('an empty emphasis list is the same as none', async ({ mount, page }) => {
  await mount(slide('The pattern', 'Ship small batches', []));
  const headline = page.getByTestId('rules-headline');
  await expect(headline).toHaveText('Ship small batches');
  await expect(headline.locator('*')).toHaveCount(0);
  expect(await headline.evaluate((element) => element.childNodes.length)).toBe(1);
});
