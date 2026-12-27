import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { POLL_STRIP_TEST_IDS as POLL_STRIP } from '../polls/testIds';
import { QA_STRIP_TEST_IDS } from '../qa/testIds';
import { expectTouchSize } from '../test-support/phone';
import { notesInView } from '../test-support/remoteInView';
import { deckId, settled, stubRemote } from '../test-support/remoteLive';

// The remote on a phone with everything on it at once: an open poll, questions to answer and one to review, and the
// deck live, which adds Join code to the bottom row.

test.use({ hasTouch: true });

// Wholly on screen, with nothing drawn over its middle. Nothing here scrolls first, as a tap would.
async function expectNextOnScreen(page: Page) {
  const next = page.getByTestId('speaker-next');
  await expect(next).toBeInViewport({ ratio: 1 });
  expect(
    await next.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }),
  ).toBe(true);
}

for (const { width, height, lines } of [
  { width: 320, height: 568, lines: 2 },
  { width: 360, height: 640, lines: 2 },
  { width: 360, height: 740, lines: 3 },
  { width: 740, height: 360, lines: 2 },
  { width: 844, height: 390, lines: 2 },
]) {
  for (const timed of [false, true]) {
    test.describe(`${width}x${height}${timed ? ' with a time limit' : ''}`, () => {
      test('Remote_WithAPollAndAQuestion_ShouldKeepTheNotesReadable', async ({ mount, page }) => {
        await page.setViewportSize({ width, height });
        await stubRemote(page, timed);
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        await settled(page, timed);

        expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(lines);
        await expectNextOnScreen(page);
        for (const id of [
          POLL_STRIP.fold,
          QA_STRIP_TEST_IDS.fold,
          'speaker-previous',
          'speaker-next',
          'speaker-slides',
          'speaker-skip',
          'speaker-blackout',
          'speaker-join-bar',
        ])
          await expectTouchSize(page.getByTestId(id));
      });
    });
  }
}

for (const [width, height] of [
  [320, 568],
  [740, 360],
]) {
  for (const [strip, fold] of [
    ['poll', POLL_STRIP.fold],
    ['questions', QA_STRIP_TEST_IDS.fold],
  ]) {
    test.describe(`${width}x${height} ${strip} open`, () => {
      test('Remote_WithAStripOpen_ShouldKeepNextOnScreen', async ({ mount, page }) => {
        await page.setViewportSize({ width, height });
        await stubRemote(page, true);
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        await settled(page, true);

        await page.getByTestId(fold).click();

        await expect(page.getByTestId(fold)).toHaveAttribute('aria-expanded', 'true');
        await expectNextOnScreen(page);
      });
    });
  }
}

for (const [width, height] of [
  [320, 568],
  [740, 360],
]) {
  test.describe(`${width}x${height}`, () => {
    test('Remote_WithThePresenterWindowNote_ShouldKeepNextOnScreen', async ({ mount, page }) => {
      await page.setViewportSize({ width, height });
      await stubRemote(page, true);
      // A phone that opens the presenter window is sent to the remote, with the note.
      await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });
      await settled(page, true);

      await expect(page.getByTestId('presenter-window-note')).toBeInViewport();
      await expectNextOnScreen(page);
    });
  });
}
