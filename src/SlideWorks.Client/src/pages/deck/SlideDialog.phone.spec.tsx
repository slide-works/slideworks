import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPageView, LooksView } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { guestView } from '../../test-support/fixtures/guestStates';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../../test-support/fixtures/lookViewOf';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { PHONE, SIDEWAYS, expectTouchSize, fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { SLIDE_DIALOG_TEST_IDS as IDS } from './testIds';

const looks: LooksView = {
  templates: TEMPLATES.map(looksTemplateOf),
  palettes: PALETTES.map(looksPaletteOf),
};

async function open(page: Page, view: DeckPageView = deckPage) {
  await page.route('**/api/looks', (r) => r.fulfill({ json: looks }));
  await page.route(`**${deckPage.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubQaControlApi(page, view.id, { control: qaControlView('live') });
  await stubApi(page, { '/api/me': { json: me }, [`/api/decks/${view.id}`]: { json: view } });
}

const at = { hooksConfig: { route: `/decks/${deckPage.id}#2` } };
const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

// Notes long enough that the dialog scrolls well past the title row on any font, without waiting for the checks, which
// the browser measures after the slide is drawn.
const longNotes: DeckPageView = {
  ...deckPage,
  slides: deckPage.slides.map((slide) => ({
    ...slide,
    notes: Array.from({ length: 20 }, (_, line) => `Point ${line + 1} to say to the room.`).join(
      '\n',
    ),
  })),
};

for (const [name, phone] of [
  ['upright', PHONE],
  ['sideways', SIDEWAYS],
] as const) {
  test.describe(name, () => {
    test.use(phone);

    test(`SlideDialog_WhenScrolledOnAPhone_ShouldKeepPresentAndCloseInView (${name})`, async ({
      mount,
      page,
    }) => {
      await open(page, longNotes);
      await mount(<AppRoutes />, at);
      await expect(page.getByTestId(IDS.title)).toBeFocused();
      const before = await box(page, IDS.close);

      await page.getByTestId('selected-link').scrollIntoViewIfNeeded();
      await page.getByTestId(IDS.dialog).evaluate((el) => (el.scrollTop = el.scrollHeight));

      expect(await page.getByTestId(IDS.dialog).evaluate((el) => el.scrollTop)).toBeGreaterThan(
        100,
      );
      expect((await box(page, IDS.close)).y).toBe(before.y);
      // Nothing scrolled under the title row is drawn over it.
      for (const id of [IDS.present, IDS.presentMenu, IDS.close]) {
        await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
        await page.getByTestId(id).click({ trial: true });
      }
    });
  });
}

test.describe('sideways phone', () => {
  test.use(SIDEWAYS);

  for (const live of [false, true]) {
    test(`SlideDialog_OnASidewaysPhone_ShouldShowTheWholeSlideAndItsButtons${live ? ' while a talk is live' : ''}`, async ({
      mount,
      page,
    }) => {
      await open(page, { ...deckPage, join: { ...deckPage.join, live } });
      await mount(<AppRoutes />, at);
      await expect(page.getByTestId(IDS.title)).toBeFocused();
      await expect(page.getByTestId(IDS.liveHint)).toHaveCount(live ? 1 : 0);
      await fontsLoaded(page);

      await expect(page.getByTestId(IDS.slide)).toBeInViewport({ ratio: 1 });
      for (const id of [IDS.previous, IDS.next]) {
        await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
        await expectTouchSize(page.getByTestId(id));
      }
      const slide = await box(page, IDS.slide);
      const frame = await box(page, IDS.dialog);
      const header = await box(page, IDS.close);
      expect(slide.y).toBeGreaterThan(header.y + header.height);
      expect(slide.y + slide.height).toBeLessThanOrEqual(frame.y + frame.height);
      expect(slide.width / slide.height).toBeCloseTo(16 / 9, 1);
      // Still large enough to read, and in the middle.
      expect(slide.height).toBeGreaterThan(180);
      expect(slide.x + slide.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0);
    });
  }

  for (const live of [false, true]) {
    test(`SlideDialog_WhenTheTextIsTwiceAsLargeSideways_ShouldKeepTheSlideReadable${live ? ' while a talk is live' : ''}`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width: 740, height: 360 });
      await open(page, { ...deckPage, join: { ...deckPage.join, live } });
      await mount(<AppRoutes />, at);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });

      await expect.poll(async () => (await box(page, IDS.slide)).width).toBe(320);
      // The dialog scrolls to what no longer fits.
      await page.getByTestId(IDS.next).click();
      await expect(page.getByTestId(IDS.title)).toHaveText(/^Slide 3/);
    });
  }
});

test.describe('upright phone', () => {
  test.use(PHONE);

  test('SlideDialog_OnAnUprightPhone_ShouldKeepTheSlideAtTheDialogsWidth', async ({
    mount,
    page,
  }) => {
    await open(page);
    await mount(<AppRoutes />, at);

    await expect.poll(async () => (await box(page, IDS.slide)).width).toBe(328);
    await expectTouchSize(page.getByTestId(IDS.close));
  });
});
