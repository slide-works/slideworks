import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { POLL_STRIP_TEST_IDS as POLL_STRIP } from '../polls/testIds';
import { QA_STRIP_TEST_IDS } from '../qa/testIds';
import { expectNoSidewaysScroll, expectTouchSize, fontsLoaded } from '../test-support/phone';
import { notesInView } from '../test-support/remoteInView';
import { deckId, settled, stubRemote } from '../test-support/remoteLive';

// The phone remote on the screens of foldables and tablets: unfolded and short tablets put the notes beside the slide,
// and a cover screen, wide and short, has a narrower slide above them.

test.use({ hasTouch: true });

const BUTTONS = [
  'speaker-previous',
  'speaker-next',
  'speaker-slides',
  'speaker-skip',
  'speaker-blackout',
];

async function expectUsable(page: Page) {
  await expect(page.getByTestId('speaker-next')).toBeInViewport({ ratio: 1 });
  for (const id of BUTTONS) await expectTouchSize(page.getByTestId(id));
  await expectNoSidewaysScroll(page);
}

const boxOf = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!;

for (const [width, height] of [
  [890, 506],
  [1024, 600],
  [1024, 601],
]) {
  test.describe(`${width}x${height}`, () => {
    test('Remote_WhenOnAWideTouchScreen_ShouldPutTheNotesBesideTheSlide', async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await stubRemote(page, false);
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
      await settled(page, false);

      const slide = await boxOf(page, 'speaker-now');
      const notes = await boxOf(page, 'speaker-notes');
      expect(notes.x).toBeGreaterThan(slide.x + slide.width);
      expect(notes.y).toBeLessThan(slide.y + slide.height);
      expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
      await expectUsable(page);
    });
  });
}

for (const [width, height] of [
  [475, 631],
  [466, 558],
]) {
  for (const { live, lines, state } of [
    { live: true, lines: 2, state: 'live' },
    { live: false, lines: 3, state: 'with nothing live' },
  ]) {
    test.describe(`${width}x${height} ${state}`, () => {
      test('Remote_WhenOnACoverScreen_ShouldShowWholeLinesOfNotes', async ({ mount, page }) => {
        await page.setViewportSize({ width, height });
        await stubRemote(page, false, { live });
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        if (live) await settled(page, false);
        else {
          await expect(page.getByTestId('speaker-notes')).toBeVisible();
          await expect(page.getByTestId(POLL_STRIP.fold)).toHaveCount(0);
          await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toHaveCount(0);
          await fontsLoaded(page);
        }

        await expect
          .poll(async () => (await notesInView(page)).lines)
          .toBeGreaterThanOrEqual(lines);
        await expectUsable(page);
      });
    });
  }
}

for (const { width, height, beside } of [
  { width: 360, height: 740, beside: false },
  { width: 390, height: 844, beside: false },
  { width: 740, height: 360, beside: true },
]) {
  test.describe(`${width}x${height}`, () => {
    test('Remote_WhenOnAPhone_ShouldKeepItsLayout', async ({ mount, page }) => {
      await page.setViewportSize({ width, height });
      await stubRemote(page, false);
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
      await settled(page, false);

      // The slide fills its column, inside 16 px at each side.
      const slide = await boxOf(page, 'speaker-now');
      const notes = await boxOf(page, 'speaker-notes');
      expect(slide.x).toBeCloseTo(16, 0);
      expect(slide.width).toBeCloseTo((beside ? width / 2 : width) - 32, 0);
      if (beside) expect(notes.x).toBeGreaterThan(slide.x + slide.width);
      else expect(notes.y).toBeGreaterThan(slide.y + slide.height);
      await expectUsable(page);
    });
  });
}
