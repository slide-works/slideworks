import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { deckFiles } from '../../test-support/fixtures/screens';
import { foldHalfOpen, unfold } from '../../test-support/halfOpen';
import { handOutHarness } from '../../test-support/HandOutHarness';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
} from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import type { PresenterFile } from '../types';
import { HAND_OUT_CARD_TEST_IDS as CARD } from './testIds';

const LONG = `${'a'.repeat(116)}.pdf`;
const files: PresenterFile[] = ['a', 'b', 'c'].map((letter) => ({
  ...deckFiles.presenterFiles[0],
  id: `df_${letter}`,
  name: `${letter}${LONG}`,
}));

const notesHeight = async (page: Page) =>
  (await page.getByTestId('presenter-notes').boundingBox())!.height;

// Every button can be scrolled to and is big enough to touch, and nothing is wider than its place.
async function expectCardUsable(page: Page) {
  await expect(page.getByTestId(CARD.press)).toHaveCount(3);
  await fontsLoaded(page);
  await expectNoSidewaysScroll(page);
  expect(
    await page.getByTestId(CARD.card).evaluate((card) => card.scrollWidth - card.clientWidth),
  ).toBe(0);
  for (const press of await page.getByTestId(CARD.press).all()) {
    await press.evaluate((button) => button.scrollIntoView({ block: 'center' }));
    await expectTouchSize(press);
    await expectUncovered(press);
  }
}

async function expectHalfTheNotesKeptAndEveryButton(
  page: Page,
  talk: Awaited<ReturnType<typeof handOutHarness>>,
  served: PresenterFile[],
) {
  await expectCardUsable(page);
  const shared = await notesHeight(page);
  await page.keyboard.press('n');
  await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
  await expectCardUsable(page);
  await page.keyboard.press('n');
  // The same slide without its files: Now is a few pixels lower on another one.
  served.splice(0);
  talk.filesChanged();
  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  expect(shared).toBeGreaterThanOrEqual((await notesHeight(page)) / 2 - 1);
}

for (const [name, size] of [
  ['Upright', TABLET_SIZES.ipad11Upright],
  ['Sideways', TABLET_SIZES.ipad11Sideways],
] as const) {
  for (const text of ['100%', '200%']) {
    test.describe(`${name} at ${text} text`, () => {
      test.use({ hasTouch: true, viewport: size });

      test(`HandOutCard_OnATablet${name}At${text.slice(0, -1)}PercentText_ShouldFitThreeLongNamesAndKeepTheNotes`, async ({
        mount,
        page,
      }) => {
        const served = [...files];
        const talk = await handOutHarness(page, { screen: 'presenter', files: served });
        await mount(<AppRoutes />, talk.route);
        await talk.ready();
        await page.evaluate((to) => (document.documentElement.style.fontSize = to), text);

        await expectHalfTheNotesKeptAndEveryButton(page, talk, served);
      });
    });
  }
}

test.describe('half open', () => {
  test.use({ hasTouch: true });
  test.afterEach(({ page }) => unfold(page));

  test('HandOutCard_WhenHalfOpen_ShouldFitThreeLongNamesAndKeepTheNotes', async ({
    mount,
    page,
  }) => {
    const served = [...files];
    const talk = await handOutHarness(page, { screen: 'presenter', files: served });
    await foldHalfOpen(page, TABLET_SIZES.ipad13Half);
    await mount(<AppRoutes />, talk.route);
    await talk.ready();

    await expectHalfTheNotesKeptAndEveryButton(page, talk, served);
  });
});
