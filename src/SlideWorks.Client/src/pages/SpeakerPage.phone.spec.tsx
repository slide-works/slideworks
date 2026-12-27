import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { POLL_STRIP_TEST_IDS as POLL_STRIP } from '../polls/testIds';
import { QA_STRIP_TEST_IDS } from '../qa/testIds';
import { QUIZ_STRIP_TEST_IDS as QUIZ_STRIP } from '../quiz/presenter/testIds';
import { quizControlView } from '../test-support/fixtures/quizStates';
import { presentationControl } from '../test-support/fixtures/presenting';
import { expectTouchSize } from '../test-support/phone';
import { notesInView } from '../test-support/remoteInView';
import { deckId, POLL_SLIDE, settled, stubRemote } from '../test-support/remoteLive';
import { pushPollControl } from '../test-support/stubPollControlApi';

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
  { width: 740, height: 360, lines: 4 },
  { width: 844, height: 390, lines: 4 },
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

for (const [width, height] of [
  [360, 640],
  [360, 740],
  [390, 844],
  [740, 360],
  [475, 631],
  [466, 558],
  [1024, 600],
]) {
  for (const timed of [false, true]) {
    test.describe(`${width}x${height} quiz${timed ? ' with a time limit' : ''}`, () => {
      test('Remote_WithAFoldedQuiz_ShouldLeaveTheNotesAsMuchRoomAsAFoldedPoll', async ({
        mount,
        page,
      }) => {
        await page.setViewportSize({ width, height });
        const hub = await stubRemote(page, timed);
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        await settled(page, timed);
        const height_ = async (id: string) => (await page.getByTestId(id).boundingBox())!.height;
        const poll = { strip: await height_(POLL_STRIP.strip), notes: await notesInView(page) };

        const sent = quizControlView('open', { slide: POLL_SLIDE, seq: 10_000 });
        const clock = { closesAt: 90_000, limitMs: 90_000, now: 0, receivedAt: 0 };
        pushPollControl(hub, { ...sent, clock: timed ? clock : undefined });

        const fold = page.getByTestId(QUIZ_STRIP.fold);
        await expect(fold).toHaveText(
          timed ? /^Quiz open · 15 answered · \d+ s left$/ : 'Quiz open · 15 answered',
        );
        await expect(fold).toHaveAttribute('aria-expanded', 'false');
        await expectTouchSize(fold);
        expect(await height_(QUIZ_STRIP.strip)).toBe(poll.strip);
        const notes = await notesInView(page);
        expect(notes.lines).toBeGreaterThanOrEqual(poll.notes.lines);
        expect(notes.height).toBe(poll.notes.height);
        await expectNextOnScreen(page);
        // It shares its row with the questions strip, as a poll's does.
        const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
        expect(await top(QA_STRIP_TEST_IDS.fold)).toBe(await top(QUIZ_STRIP.fold));
      });
    });
  }
}

test.describe('740x360 while another phone has control', () => {
  test('Remote_WithTheControlBanner_ShouldKeepThreeLinesOfNotes', async ({ mount, page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    const hub = await stubRemote(page, true);
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await settled(page, true);

    hub.pushPresentationControl({ ...presentationControl(), deckId });

    const banner = page.getByTestId(CAPTIONS_TEST_IDS.controlBanner);
    await expect(banner).toBeVisible();
    await expectTouchSize(page.getByTestId(CAPTIONS_TEST_IDS.controlTakeControl));
    expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(3);
    // The strips start right under the banner.
    const box = (await banner.boundingBox())!;
    const strip = (await page.getByTestId(POLL_STRIP.fold).boundingBox())!;
    expect(strip.y - (box.y + box.height)).toBeGreaterThanOrEqual(0);
    expect(strip.y - (box.y + box.height)).toBeLessThanOrEqual(12);
  });
});
