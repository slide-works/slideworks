import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS as CAPTIONS } from '../captions/testIds';
import { captionLine, captionsState } from '../test-support/fixtures/captions';
import { guestView } from '../test-support/fixtures/guestStates';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { LISTEN_TEST_IDS as LISTEN } from './listen/testIds';
import { GUEST_TEST_IDS } from './testIds';

// The guest page on a book-style foldable (a Galaxy Z Fold), where the app shows it full screen in a WebView: the
// narrow cover screen, and the inner screen, which is close to 4:3 and turns either way. Sizes are CSS pixels, read off
// the app's own screenshots on the phone. On each the guest sees the slide whole, and the language chip and the Listen
// button without scrolling.
const FOLD = {
  cover: { width: 400, height: 640 },
  coverSideways: { width: 640, height: 400 },
  innerUpright: { width: 600, height: 800 },
  innerSideways: { width: 800, height: 600 },
  // The wider inner screen held sideways (about 18:13, as in the app's screenshot): a slide as wide as the screen would
  // push the captions and Listen below the bottom.
  innerSidewaysWide: { width: 920, height: 660 },
};

const view = guestView('live');

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

// The whole guest page, joined and reading Thai, with the speaker's live captions coming in.
async function followInThai(page: Page, mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) {
  await page.addInitScript(() => sessionStorage.setItem('sw-guest-language:482913', 'th'));
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  // A phone that wants another language holds "You're in" until the hub answers, then for 2 s more; the first mount in
  // a worker also builds the whole app, so 5 s is not always enough.
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible({ timeout: 15_000 });
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  hub.pushAudienceEvent(captionLine('finalTranslated'));
}

async function expectOnScreen(page: Page, target: Locator) {
  const viewport = page.viewportSize()!;
  const box = (await target.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function slideBox(page: Page) {
  const box = (await page.getByTestId(GUEST_TEST_IDS.slide).boundingBox())!;
  expect(Math.round((box.width / box.height) * 100)).toBe(178);
  return box;
}

for (const [name, size] of [
  ['cover', FOLD.cover],
  ['innerUpright', FOLD.innerUpright],
  ['innerSideways', FOLD.innerSideways],
  ['innerSidewaysWide', FOLD.innerSidewaysWide],
] as const) {
  test(`GuestPage_WhenFollowingOnFold_${name}_ShouldShowSlideLanguageAndListenWithoutScrolling`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await followInThai(page, mount);

    await slideBox(page);
    await expectOnScreen(page, page.getByTestId(GUEST_TEST_IDS.slide));
    await expectOnScreen(page, page.getByTestId(GUEST_TEST_IDS.languageChip));
    await expectOnScreen(page, page.getByTestId(CAPTIONS.guestStrip));
    await expectOnScreen(page, page.getByTestId(LISTEN.listenButton));
    await expectNoSidewaysScroll(page);
  });
}

test('GuestPage_WhenFollowingOnFoldInnerSideways_ShouldKeepTheSlideNoWiderThanTheCardsUnderIt', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(FOLD.innerSidewaysWide);
  await followInThai(page, mount);

  const slide = await slideBox(page);
  const strip = (await page.getByTestId(CAPTIONS.guestStrip).boundingBox())!;
  // One centred column: the slide is sized from the height left over, and the captions line up under it.
  expect(slide.width).toBeLessThan(FOLD.innerSidewaysWide.width - 32);
  expect(
    Math.abs(slide.x + slide.width / 2 - FOLD.innerSidewaysWide.width / 2),
  ).toBeLessThanOrEqual(1);
  expect(Math.round(strip.width)).toBe(Math.round(slide.width));
});

test('GuestPage_WhenFoldCoverIsSideways_ShouldFillTheScreenWithTheSlide', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(FOLD.coverSideways);
  await followInThai(page, mount);

  // The slide is as big as the screen allows: here the width, with a black band above and below.
  const slide = await slideBox(page);
  expect(Math.round(slide.width)).toBe(FOLD.coverSideways.width);
  await expectOnScreen(page, page.getByTestId(GUEST_TEST_IDS.slide));
  await expect(page.getByTestId(GUEST_TEST_IDS.activity)).toBeHidden();
  await expectNoSidewaysScroll(page);
});
