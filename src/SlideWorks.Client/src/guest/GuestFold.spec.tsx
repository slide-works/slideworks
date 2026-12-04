import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { GUEST_RIGHT_PANE_WIDTH } from '@slideworks/core/layout/foldLayout';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS as CAPTIONS } from '../captions/testIds';
import { captionLine, captionsState } from '../test-support/fixtures/captions';
import { guestView } from '../test-support/fixtures/guestStates';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { LISTEN_TEST_IDS as LISTEN } from './listen/testIds';
import { GUEST_TEST_IDS } from './testIds';

// The guest page on book-style foldables, where the app shows it full screen in a WebView: a narrow cover screen, and an
// inner screen that turns either way. Sizes are CSS pixels (dp, pt), from the makers' specs:
// - Galaxy Z Fold8: cover 1248x1972 px, inner 1848x2448 px, at an assumed 2.625 and 2.4 px per dp;
// - iPhone Duo (apple.com/iphone-duo/specs): cover 1398x2034 px, inner 1878x2670 px, at 3 px per pt; open, the inner
//   screen is wider than tall.
// On each the guest sees the slide whole, and the language chip, the subtitles and Listen without scrolling; held
// sideways, the cover screen shows the slide full screen.
type Size = { width: number; height: number };
const FOLDABLES: Record<string, { cover: Size; inner: Size }> = {
  galaxyZFold8: { cover: { width: 475, height: 751 }, inner: { width: 770, height: 1020 } },
  iPhoneDuo: { cover: { width: 466, height: 678 }, inner: { width: 626, height: 890 } },
};
const sideways = ({ width, height }: Size): Size => ({ width: height, height: width });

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

for (const [device, { cover, inner }] of Object.entries(FOLDABLES)) {
  for (const [screen, size] of [
    ['cover', cover],
    ['innerUpright', inner],
    ['innerSideways', sideways(inner)],
  ] as const) {
    test(`GuestPage_WhenFollowingOn_${device}_${screen}_ShouldShowSlideLanguageAndListenWithoutScrolling`, async ({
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

  // D1: held wide the inner screen shows two panes: the slide on the left, the subtitles and Listen in the right pane.
  test(`GuestPage_WhenFollowingOn_${device}_innerSideways_ShouldShowTwoPanes`, async ({
    mount,
    page,
  }) => {
    const size = sideways(inner);
    await page.setViewportSize(size);
    await followInThai(page, mount);

    const slide = await slideBox(page);
    const strip = (await page.getByTestId(CAPTIONS.guestStrip).boundingBox())!;
    const listen = (await page.getByTestId(LISTEN.listenButton).boundingBox())!;
    expect(slide.x + slide.width).toBeLessThanOrEqual(strip.x);
    expect(listen.x).toBeGreaterThanOrEqual(slide.x + slide.width);
    expect(Math.round(strip.width)).toBe(GUEST_RIGHT_PANE_WIDTH);
  });

  test(`GuestPage_WhenFollowingOn_${device}_coverSideways_ShouldFillTheScreenWithTheSlide`, async ({
    mount,
    page,
  }) => {
    const size = sideways(cover);
    await page.setViewportSize(size);
    await followInThai(page, mount);

    // The slide is as big as the screen allows: the height, with a black band each side, or the width.
    const slide = await slideBox(page);
    expect(Math.round(Math.max(slide.width / size.width, slide.height / size.height) * 100)).toBe(
      100,
    );
    await expectOnScreen(page, page.getByTestId(GUEST_TEST_IDS.slide));
    await expect(page.getByTestId(GUEST_TEST_IDS.activity)).toBeHidden();
    await expectNoSidewaysScroll(page);
  });
}
