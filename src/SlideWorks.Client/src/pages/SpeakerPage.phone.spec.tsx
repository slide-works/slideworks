import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import type { LiveView } from '../live/liveView';
import { POLL_STRIP_TEST_IDS as POLL_STRIP } from '../polls/testIds';
import { QA_STRIP_TEST_IDS } from '../qa/testIds';
import { guestView } from '../test-support/fixtures/guestStates';
import { pollControlView } from '../test-support/fixtures/pollStates';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { me } from '../test-support/fixtures/screens';
import { expectTouchSize, fontsLoaded } from '../test-support/phone';
import { notesInView } from '../test-support/remoteInView';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { stubPollControlApi } from '../test-support/stubPollControlApi';
import { stubQaControlApi } from '../test-support/stubQaControlApi';

// The remote on a phone with everything on it at once: an open poll, questions to answer and one to review, and the
// deck live, which adds Join code to the bottom row.

const POLL_SLIDE = 9;
const view = presenterView();
// Short lines, each its own paragraph, and more of them than any screen here shows.
view.slides[POLL_SLIDE - 1].notes = 'Keep each slice under a week.\n'.repeat(12);
const deckId = view.id;
const liveView: LiveView = {
  sessionId: 'session-1',
  code: view.join.code,
  codeLabel: view.join.codeLabel,
  joinUrl: view.join.joinUrl,
  hostLabel: view.join.hostLabel,
  live: true,
  joinedCount: 7,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
};

test.use({ hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.route(`**${view.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
});

async function stubRemote(page: Page, timed: boolean) {
  await stubDeckHub(page, {
    presentation: {
      state: presentationState({
        slide: POLL_SLIDE,
        timer: { state: 'paused', elapsedMs: 760000 },
      }),
    },
    audience: { state: guestView('live').state },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
    [`/api/decks/${deckId}/live`]: { json: liveView },
  });
  const poll = pollControlView('open', { slide: POLL_SLIDE, answered: 21 });
  const clock = { closesAt: 90_000, limitMs: 90_000, now: 0, receivedAt: 0 };
  await stubPollControlApi(page, deckId, { polls: [timed ? { ...poll, clock } : poll] });
  await stubQaControlApi(page, deckId);
}

// Everything that changes the height of a part has arrived, and both strips are folded.
async function settled(page: Page, timed: boolean) {
  await expect(page.getByTestId(POLL_STRIP.fold)).toHaveText(
    timed ? /21 answers · \d+ s left$/ : /21 answers$/,
  );
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toContainText('3 open · 1 to review');
  await expect(page.getByTestId('speaker-join-bar')).toBeVisible();
  await expect(page.getByTestId(POLL_STRIP.fold)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toHaveAttribute('aria-expanded', 'false');
  await fontsLoaded(page);
}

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
