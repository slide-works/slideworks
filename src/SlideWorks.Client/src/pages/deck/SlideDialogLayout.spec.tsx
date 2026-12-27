import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPageSlide, DeckPageView, LooksView, SlideFinding } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { QA_SETTINGS_CARD_TEST_IDS as QA } from '../../qa/testIds';
import { guestView } from '../../test-support/fixtures/guestStates';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../../test-support/fixtures/lookViewOf';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { SLIDE_DIALOG_TEST_IDS as IDS } from './testIds';

// The slide dialog's size comes from the window alone, so stepping never moves the slide or its buttons.

const looks: LooksView = {
  templates: TEMPLATES.map(looksTemplateOf),
  palettes: PALETTES.map(looksPaletteOf),
};

const longNotes = Array.from({ length: 40 }, (_, n) => `Point ${n + 1} to say to the room.`).join(
  '\n',
);

// Twelve slides, so the number gains a digit. Slide 1 and most others are bare; slide 10 has long notes, a long layout
// name and the deep-dive tag, and slide 11 has many checks.
const slides: DeckPageSlide[] = Array.from({ length: 12 }, (_, index) => {
  const number = index + 1;
  return {
    ...deckPage.slides[0]!,
    number,
    link: `${deckPage.playUrl}#${number}`,
    notes: number === 10 ? longNotes : null,
    deepDive: number === 10,
    ...(number === 10 && { layout: 'a-layout-with-a-remarkably-long-name-for-one-row' }),
  } as DeckPageSlide;
});

const findings: SlideFinding[] = Array.from({ length: 25 }, (_, n) => ({
  slide: 11,
  rule: 'overflow',
  severity: 'warning',
  source: 'stored',
  where: 'body',
  message: `Sample problem ${n + 1}: this text runs past the edge of its box.`,
  language: null,
}));

const view: DeckPageView = { ...deckPage, slides, findings };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/looks', (r) => r.fulfill({ json: looks }));
  await page.route(`**${deckPage.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubQaControlApi(page, view.id, { control: qaControlView('live') });
  await stubApi(page, { '/api/me': { json: me }, [`/api/decks/${view.id}`]: { json: view } });
});

const at = (slide: number) => ({ hooksConfig: { route: `/decks/${deckPage.id}#${slide}` } });
const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;
const title = (page: Page) => page.getByTestId(IDS.title);
const details = (page: Page) => page.getByTestId(IDS.details);
const scrollTop = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((element) => element.scrollTop);

async function boxes(page: Page) {
  // The slide's switches and picture come after the dialog does.
  await expect(page.getByTestId(QA.slideReactions)).toBeVisible();
  const header = (await title(page).locator('..').locator('..').boundingBox())!;
  const next = await box(page, IDS.next);
  const previous = await box(page, IDS.previous);
  const close = await box(page, IDS.close);
  const slide = await box(page, IDS.slide);
  const dialog = await box(page, IDS.dialog);
  return { dialog, header, slide, previous, next, close };
}

for (const [name, width, height] of [
  ['a desktop window', 1200, 1265],
  ['a laptop window', 1366, 768],
  ['a very short window', 1024, 500],
  ['the narrowest window that is not a phone', 640, 800],
  ['a phone', 390, 844],
  ['a small phone', 320, 640],
] as const) {
  test(`SlideDialog_WhenSteppingIn${name.replace(/(^| )\w/g, (c) => c.trim().toUpperCase())}_ShouldMoveNothing`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await mount(<AppRoutes />, at(1));
    await expect(title(page)).toBeFocused();
    const first = await boxes(page);

    for (let number = 2; number <= 12; number++) {
      await page.getByTestId(IDS.next).click();
      await expect(title(page)).toHaveText(`Slide ${number} of 12`);
      expect(await boxes(page), `slide ${number}`).toEqual(first);
    }
    for (let number = 11; number >= 9; number--) {
      await page.getByTestId(IDS.previous).click();
      await expect(title(page)).toHaveText(`Slide ${number} of 12`);
      expect(await boxes(page), `back to slide ${number}`).toEqual(first);
    }
  });
}

for (const [width, height, margin] of [
  [1200, 1265, 32],
  [1366, 768, 32],
] as const) {
  test(`SlideDialog_WhenTheWindowIs${width}By${height}_ShouldBePinnedTopAndBottom`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await mount(<AppRoutes />, at(1));
    await expect(title(page)).toBeFocused();

    const dialog = await box(page, IDS.dialog);
    expect(dialog.y).toBeCloseTo(margin, 0);
    expect(dialog.height).toBeCloseTo(height - 2 * margin, 0);
    // Nothing is pushed out: only the details scroll.
    expect(
      await page.getByTestId(IDS.dialog).evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBe(0);
    const slide = await box(page, IDS.slide);
    const picture = (await page.getByTestId(IDS.slide).locator('> div').boundingBox())!;
    expect(picture.width / picture.height).toBeCloseTo(16 / 9, 1);
    expect(picture.x + picture.width / 2).toBeCloseTo(slide.x + slide.width / 2, 0);
    expect((await details(page).boundingBox())!.height).toBeGreaterThanOrEqual(192);
  });
}

test('SlideDialog_WhenTheWindowIsResized_ShouldResizeWithIt', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1200, height: 1265 });
  await mount(<AppRoutes />, at(1));
  await expect(title(page)).toBeFocused();
  await expect.poll(async () => (await box(page, IDS.dialog)).height).toBe(1201);
  const tall = await box(page, IDS.slide);

  await page.setViewportSize({ width: 1200, height: 700 });

  await expect.poll(async () => (await box(page, IDS.dialog)).height).toBe(636);
  // Too short for the slide at the dialog's width: it gives up height to the details.
  expect((await box(page, IDS.slide)).height).toBeLessThan(tall.height);
});

test('SlideDialog_WhenTheDetailsAreLong_ShouldScrollThemAndStartTheNextSlideAtTheTop', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mount(<AppRoutes />, at(10));
  await expect(title(page)).toBeFocused();
  const region = page.getByRole('region', { name: 'Slide details' });
  await expect(region).toHaveAttribute('data-testid', IDS.details);

  await region.focus();
  // To the end and there, so no smooth scroll is still running when the slide changes.
  await page.keyboard.press('End');
  await expect
    .poll(() =>
      details(page).evaluate((el) => el.scrollHeight - el.clientHeight - Math.ceil(el.scrollTop)),
    )
    .toBeLessThanOrEqual(0);
  expect(await scrollTop(page, IDS.details)).toBeGreaterThan(0);
  expect(await scrollTop(page, IDS.dialog)).toBe(0);

  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Slide 11 of 12');
  await expect(region).toBeFocused();
  expect(await scrollTop(page, IDS.details)).toBe(0);
  await details(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
  expect(await scrollTop(page, IDS.details)).toBeGreaterThan(0);

  await page.getByTestId(IDS.previous).click();
  await expect(title(page)).toHaveText('Slide 10 of 12');
  expect(await scrollTop(page, IDS.details)).toBe(0);
});

test('SlideDialog_WhenAPhoneIsScrolledAsFarAsNext_ShouldKeepItThereOnAShorterSlide', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(<AppRoutes />, at(10));
  await expect(title(page)).toBeFocused();
  await expect(page.getByTestId(QA.slideReactions)).toBeVisible();
  // Next just under where the title row is, or would be if it stuck.
  const header = (await title(page).locator('..').locator('..').boundingBox())!;
  const down = (await box(page, IDS.next)).y - header.height;
  await page.getByTestId(IDS.dialog).evaluate((el, by) => (el.scrollTop = by), down);
  const before = await box(page, IDS.next);
  expect(before.y).toBeLessThan(header.height + 2);

  await page.getByTestId(IDS.previous).click();
  await expect(title(page)).toHaveText('Slide 9 of 12');

  expect(await box(page, IDS.next)).toEqual(before);
});
