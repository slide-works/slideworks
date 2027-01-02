import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import type { LiveView } from '../live/liveView';
import type { PresentationState } from '../presentation/types';
import { guestView } from '../test-support/fixtures/guestStates';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { me } from '../test-support/fixtures/screens';
import { SLIDE_WHEEL_TEST_IDS } from '../slides/wheel/testIds';
import { WHEEL_SLIDE_TEST_IDS } from '../slides/layouts/wheelTestIds';
import { landedWheel, readyWheel, spinningWith, WHEEL_KEY } from '../test-support/fixtures/wheel';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub, type StubPresentationOptions } from '../test-support/stubDeckHub';
import { stubPollControlApi } from '../test-support/stubPollControlApi';
import { stubQaControlApi } from '../test-support/stubQaControlApi';
import { QA_STRIP_TEST_IDS } from '../qa/testIds';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../quickPolls/messages';
import { askTileTestId, QUICK_STRIP_TEST_IDS } from '../quickPolls/remote/testIds';
import { QUICK_POLL_TEST_IDS } from '../quickPolls/testIds';
import { quickPollControl } from '../test-support/fixtures/quickPollStates';
import { PHONE } from '../test-support/phone';
import { PLAIN_SLIDE, quickPollHarness } from '../test-support/QuickPollHarness';

const view = presenterView();
const deckId = view.id;
const route = { hooksConfig: { route: `/remote/${deckId}` } };
const presenterPath = `/api/decks/${deckId}/presenter`;

// A paused timer, so nothing on the page moves on its own.
const paused = (overrides: Partial<PresentationState> = {}) =>
  presentationState({ timer: { state: 'paused', elapsedMs: 760000 }, ...overrides });

test.beforeEach(async ({ page }) => {
  await page.route(`**${view.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
});

// The owner on their phone: the presenter view answers and the hub plays the presentation.
async function open(page: Page, presentation: StubPresentationOptions, presenterStatus = 200) {
  await stubApi(page, {
    '/api/me': { json: me },
    [presenterPath]:
      presenterStatus === 200
        ? { json: view }
        : { status: presenterStatus, json: { error: 'Deck not found' } },
  });
  return stubDeckHub(page, { presentation });
}

const live = (page: Page) =>
  expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');

test('speaker mode joins as a phone and shows the slide, the next row and the notes', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: paused() });
  await mount(<AppRoutes />, route);

  await live(page);
  expect(hub.presentationJoins).toHaveLength(1);
  expect(hub.presentationJoins[0]).toMatchObject({ deckId, role: 'phone' });
  expect(hub.presentationJoins[0].label).not.toBe('');
  await expect(page.getByTestId('speaker-count')).toHaveText('8 / 16');
  await expect(page.getByTestId('speaker-part')).toHaveText('Slice it');
  await expect(page.getByTestId('speaker-now')).toHaveAttribute('data-slide', '8');
  await expect(page.getByTestId('speaker-next-label')).toHaveText('slide 9');
  await expect(page.getByTestId('speaker-next-note')).toHaveText('2 deep dives ahead');
  await expect(page.getByTestId('speaker-notes')).toContainText('Keep each slice under a week');
  await expect(page.getByTestId('speaker-time-left')).toHaveText('17:20 left');
  await expect(page.getByTestId('speaker-next')).toHaveAccessibleName(
    'Next: slide 9: The difference is when the customer gets to answer',
  );
  await expect(page.getByTestId('speaker-previous')).toHaveAccessibleName(
    'Previous: slide 7: Slice it thin',
  );
});

// Slide 8 made a wheel slide. Without a key it is a template's own layout named `wheel`, which has no wheel.
function wheelOnEight(wheel: { key: string } | undefined) {
  const served = presenterView();
  served.slides[7] = {
    ...served.slides[7],
    layout: 'wheel',
    slots: { headline: 'Who goes first?', entries: ['Ploy', 'Noor', 'Mateo', 'Yuki'] },
    steps: 1,
    wheel,
  } as (typeof served.slides)[number];
  return served;
}

async function openOnWheel(
  page: Page,
  served: ReturnType<typeof presenterView>,
  state: PresentationState,
) {
  await stubApi(page, { '/api/me': { json: me }, [presenterPath]: { json: served } });
  return stubDeckHub(page, { presentation: { state } });
}

test('SpeakerPage_WhenNextIsTheWheelsStep_ShouldSayWhatItDoes', async ({ mount, page }) => {
  const served = wheelOnEight({ key: WHEEL_KEY });
  const state = paused({ slide: 8, step: 0, wheel: readyWheel() });
  const hub = await openOnWheel(page, served, state);
  await mount(<AppRoutes />, route);
  await live(page);
  const label = page.getByTestId('speaker-next-label');
  const next = page.getByTestId('speaker-next');
  await expect(label).toHaveText('spin the wheel');
  await expect(next).toHaveAccessibleName(`Next: spin the wheel: ${served.slides[7].headline}`);
  await expect(page.getByTestId('speaker-notes')).toContainText('Notes');
  await expect(page.getByTestId('speaker-notes-step')).toHaveCount(0);

  // Back at step 0 with a pick, Next shows it and doesn't spin.
  hub.pushState({ ...state, seq: 50, wheel: landedWheel() });
  await expect(label).toHaveText('show the result');
  await expect(next).toHaveAccessibleName(`Next: show the result: ${served.slides[7].headline}`);

  // On the wheel's step, Previous goes to the slide alone.
  hub.pushState({ ...state, seq: 51, step: 1, wheel: landedWheel() });
  await expect(page.getByTestId('speaker-now')).toHaveAttribute('data-step', '1');
  await expect(page.getByTestId('speaker-notes-step')).toHaveCount(0);
  await expect(page.getByTestId('speaker-previous')).toHaveAccessibleName(
    `Previous: slide 8: ${served.slides[7].headline}`,
  );
});

test('SpeakerPage_WhenNextIsAStepOfTheWheel_ShouldDrawItWithTheRoomsWheel', async ({
  mount,
  page,
}) => {
  const served = wheelOnEight({ key: WHEEL_KEY });
  // Mateo has been taken off and nothing is picked.
  const state = paused({ slide: 8, step: 0, wheel: { ...readyWheel(), on: 3, off: [2] } });
  const hub = await openOnWheel(page, served, state);
  await mount(<AppRoutes />, route);
  await live(page);
  const picture = page.getByTestId('speaker-next-row');
  const result = picture.getByTestId(SLIDE_WHEEL_TEST_IDS.result);
  const picked = picture.getByTestId(SLIDE_WHEEL_TEST_IDS.picked);
  const drawing = picture.getByTestId(WHEEL_SLIDE_TEST_IDS.drawing);
  const outline = picture.getByTestId(SLIDE_WHEEL_TEST_IDS.outline);

  await expect(picture.getByTestId(SLIDE_WHEEL_TEST_IDS.slice)).toHaveText([
    'Ploy',
    'Noor',
    'Yuki',
  ]);
  await expect(result).toHaveText('3 on the wheel');
  await expect(picked).toHaveCount(0);

  // Back at step 0 while the room's wheel turns. Its spin outlasts the test.
  hub.pushState({ ...state, seq: 50, wheel: spinningWith(60_000) });
  await expect(result).toHaveText('Spinning');
  await expect(drawing).toHaveAttribute('aria-label', 'Wheel, spinning');
  await expect(picked).toHaveCount(0);
  await expect(outline).toHaveCount(0);

  hub.pushState({ ...state, seq: 51, wheel: landedWheel() });
  await expect(picked).toHaveText('Noor');
  await expect(drawing).toHaveAttribute('aria-label', 'Wheel, stopped on Noor');
  await expect(outline).toHaveCount(1);
});

test('SpeakerPage_WhenALayoutNamedWheelHasNoWheel_ShouldKeepARevealsWords', async ({
  mount,
  page,
}) => {
  const served = wheelOnEight(undefined);
  await openOnWheel(page, served, paused({ slide: 8, step: 0 }));
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-next-label')).toHaveText('reveal 1 of 1');
  await expect(page.getByTestId('speaker-next')).toHaveAccessibleName(
    `Next: reveal 1 of 1: ${served.slides[7].headline}`,
  );
  await expect(page.getByTestId('speaker-notes-step')).toHaveText('· reveal 0 of 1');
});

test('Next and Previous send the positions navigate works out', async ({ mount, page }) => {
  // Slide 3 has 4 reveals.
  const hub = await open(page, { state: paused({ slide: 3, step: 0 }) });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-next-label')).toHaveText('reveal 1 of 4');

  await page.getByTestId('speaker-next').click();
  await expect(page.getByTestId('speaker-now')).toHaveAttribute('data-step', '1');
  expect(hub.updates).toEqual([{ slide: 3, step: 1, black: false, skipDeepDives: false }]);
  await expect(page.getByTestId('speaker-notes-step')).toHaveText('· reveal 1 of 4');

  // From slide 4, Previous lands on slide 3 with all its steps shown (K12).
  hub.pushState(paused({ seq: 50, slide: 4, step: 0 }));
  await expect(page.getByTestId('speaker-now')).toHaveAttribute('data-slide', '4');
  await page.getByTestId('speaker-previous').click();
  await expect(page.getByTestId('speaker-now')).toHaveAttribute('data-slide', '3');
  expect(hub.updates[1]).toEqual({ slide: 3, step: 4, black: false, skipDeepDives: false });
});

test('Skip deep dives turns skipping on, and Next then steps over the deep dive', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: paused({ slide: 9 }) });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-skip')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('speaker-next-label')).toHaveText('slide 10');

  await page.getByTestId('speaker-skip').click();
  await expect(page.getByTestId('speaker-skip')).toHaveAttribute('aria-pressed', 'true');
  expect(hub.updates).toEqual([{ slide: 9, step: 0, black: false, skipDeepDives: true }]);
  await expect(page.getByTestId('speaker-next-label')).toHaveText('slide 11');
  await expect(page.getByTestId('speaker-next-note')).toHaveText('skipping deep dive 10');

  await page.getByTestId('speaker-next').click();
  await expect(page.getByTestId('speaker-count')).toHaveText('11 / 16');
  expect(hub.updates[1]).toEqual({ slide: 11, step: 0, black: false, skipDeepDives: true });
});

test('Blackout sends black and says the room sees a black screen', async ({ mount, page }) => {
  const hub = await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-black-notice')).toHaveCount(0);

  await page.getByTestId('speaker-blackout').click();
  await expect(page.getByTestId('speaker-blackout')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('speaker-black-notice')).toHaveText('The room sees a black screen');
  expect(hub.updates).toEqual([{ slide: 8, step: 0, black: true, skipDeepDives: false }]);

  await page.getByTestId('speaker-blackout').click();
  await expect(page.getByTestId('speaker-black-notice')).toHaveCount(0);
  expect(hub.updates[1]).toEqual({ slide: 8, step: 0, black: false, skipDeepDives: false });
});

test('Slides opens the sheet, and a row jumps there and closes it', async ({ mount, page }) => {
  const hub = await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);

  await page.getByTestId('speaker-slides').click();
  await expect(page.getByTestId('slides-sheet')).toBeVisible();
  await page.getByTestId('slides-sheet-row-12').click();

  await expect(page.getByTestId('slides-sheet')).toHaveCount(0);
  await expect(page.getByTestId('speaker-count')).toHaveText('12 / 16');
  expect(hub.updates).toEqual([{ slide: 12, step: 0, black: false, skipDeepDives: false }]);
  await expect(page.getByTestId('speaker-next')).toBeFocused();
});

test('closing the sheet without a jump sends nothing and puts focus back on Slides', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);

  await page.getByTestId('speaker-slides').click();
  await page.getByRole('button', { name: 'Close slides' }).click();

  await expect(page.getByTestId('slides-sheet')).toHaveCount(0);
  await expect(page.getByTestId('speaker-slides')).toBeFocused();
  expect(hub.updates).toEqual([]);
});

test('reconnecting disables the buttons, keeps the notes, and sends nothing', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: paused({ slide: 12 }), holdJoin: true });
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await live(page);
  await page.getByTestId('speaker-next').focus();

  hub.drop();

  await expect(page.getByTestId('speaker-reconnecting')).toBeVisible();
  await expect(page.getByTestId('speaker-reconnecting')).toContainText('was last on slide 12');
  await expect(page.getByTestId('speaker-reconnecting')).toBeFocused();
  for (const id of [
    'speaker-next',
    'speaker-previous',
    'speaker-slides',
    'speaker-skip',
    'speaker-blackout',
    'speaker-timer',
  ]) {
    await expect(page.getByTestId(id)).toBeDisabled();
  }
  await expect(page.getByTestId('speaker-notes')).toContainText('Notes for slide 12 (last known)');
  await expect(page.getByTestId('speaker-notes')).toContainText('Lead time');
  await page.getByTestId('speaker-next').click({ force: true });

  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();
  await live(page);
  await expect(page.getByTestId('speaker-reconnecting')).toHaveCount(0);
  await expect(page.getByTestId('speaker-next')).toBeEnabled();
  await expect(page.getByTestId('speaker-next')).toBeFocused();
  expect(hub.updates).toEqual([]);
});

test('Next at the end of the deck hands focus to Previous', async ({ mount, page }) => {
  const hub = await open(page, { state: paused({ slide: 15 }) });
  await mount(<AppRoutes />, route);
  await live(page);
  await page.getByTestId('speaker-next').focus();

  await page.keyboard.press('Enter');

  await expect(page.getByTestId('speaker-count')).toHaveText('16 / 16');
  expect(hub.updates).toEqual([{ slide: 16, step: 0, black: false, skipDeepDives: false }]);
  await expect(page.getByTestId('speaker-next')).toBeDisabled();
  await expect(page.getByTestId('speaker-next')).toHaveAccessibleName(
    'Next: at the end of the deck',
  );
  await expect(page.getByTestId('speaker-previous')).toBeFocused();
});

test('an open sheet hides while reconnecting and takes focus back when live again', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: paused(), holdJoin: true });
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await live(page);
  await page.getByTestId('speaker-slides').click();
  await expect(page.getByTestId('slides-sheet')).toBeVisible();

  hub.drop();

  await expect(page.getByTestId('slides-sheet')).toHaveCount(0);
  await expect(page.getByTestId('speaker-reconnecting')).toBeFocused();
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();
  await expect(page.getByTestId('slides-sheet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close slides' })).toBeFocused();
  expect(hub.updates).toEqual([]);
});

test('SpeakerPage_WhenTheQuestionsListIsOpenAsTheSlidesSheetReturns_ShouldLeaveTheSheetUsable', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [presenterPath]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: { state: paused(), holdJoin: true },
    audience: { state: guestView('live').state },
  });
  await stubPollControlApi(page, deckId, { polls: [] });
  await stubQaControlApi(page, deckId);
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await live(page);
  await page.getByTestId('speaker-slides').click();
  await expect(page.getByTestId('slides-sheet')).toBeVisible();
  hub.drop();
  await expect(page.getByTestId('slides-sheet')).toHaveCount(0);
  // The questions list is opened while the connection is lost.
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId(QA_STRIP_TEST_IDS.fold).click();
  await page.getByTestId(QA_STRIP_TEST_IDS.all).click();
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.sheet)).toBeVisible();

  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();

  await expect(page.getByTestId('slides-sheet')).toBeVisible();
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.sheet)).toHaveCount(0);
  const done = page.getByRole('button', { name: 'Close slides' });
  await expect(done).toBeFocused();
  await done.click();
  await expect(page.getByTestId('speaker-slides')).toBeFocused();
  await page.getByTestId(QA_STRIP_TEST_IDS.all).click();
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.sheet)).toBeVisible();
});

test('a 404 on the presenter view says the presentation is not yours', async ({ mount, page }) => {
  await open(page, { state: paused() }, 404);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('speaker-not-yours')).toHaveText(
    "This presentation isn't yours, or it doesn't exist",
  );
  await expect(page.getByTestId('speaker-next')).toHaveCount(0);
});

test('a refused join says the presentation is not yours', async ({ mount, page }) => {
  const hub = await open(page, { state: paused(), refuse: true });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('speaker-not-yours')).toHaveText(
    "This presentation isn't yours, or it doesn't exist",
  );
  expect(hub.presentationJoins).toHaveLength(1);
  await expect(page.getByTestId('speaker-next')).toHaveCount(0);
});

test('a failed update shows a message and the slide stays', async ({ mount, page }) => {
  const hub = await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);
  hub.fail('UpdatePresentation', 'Not presenting');

  await page.getByTestId('speaker-next').click();

  await expect(page.getByTestId('speaker-error')).toHaveText(
    "That didn't reach the talk, so nothing changed. Try again.",
  );
  await expect(page.getByTestId('speaker-count')).toHaveText('8 / 16');

  await page.getByTestId('speaker-next').click();
  await expect(page.getByTestId('speaker-count')).toHaveText('9 / 16');
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

test('a failed timer call shows a message and the timer stays as it was', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: presentationState() });
  await mount(<AppRoutes />, route);
  await live(page);
  hub.fail('SetTimer', 'Not presenting');

  await page.getByTestId('speaker-timer').click();

  await expect(page.getByTestId('speaker-error')).toHaveText(
    "That didn't reach the talk, so nothing changed. Try again.",
  );
  await expect(page.getByTestId('speaker-timer')).toHaveAttribute('data-state', 'running');
  expect(hub.timers).toEqual(['pause']);
});

test('a presenter view that fails to load says so, and Try again loads it', async ({
  mount,
  page,
}) => {
  let calls = 0;
  let failing = true;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${presenterPath}`, (r) => {
    calls += 1;
    return failing
      ? r.fulfill({ status: 500, json: { error: 'Something went wrong.' } })
      : r.fulfill({ json: view });
  });
  await stubDeckHub(page, { presentation: { state: paused() } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('speaker-load-failed')).toContainText("Couldn't load this talk.");
  // The first read and the one after joining the deck's events (SW-569 C9) have both failed.
  await expect.poll(() => calls).toBe(2);
  failing = false;
  await page.getByTestId('speaker-load-retry').click();

  await live(page);
  await expect(page.getByTestId('speaker-count')).toHaveText('8 / 16');
});

test('tapping the timer pauses it, and tapping again resumes it', async ({ mount, page }) => {
  const hub = await open(page, { state: presentationState() });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-timer')).toHaveAttribute('data-state', 'running');

  await page.getByTestId('speaker-timer').click();
  await expect(page.getByTestId('speaker-timer')).toHaveAttribute('data-state', 'paused');
  await page.getByTestId('speaker-timer').click();
  await expect(page.getByTestId('speaker-timer')).toHaveAttribute('data-state', 'running');
  expect(hub.timers).toEqual(['pause', 'resume']);
});

test('the timer turns amber with 5 minutes left and red once over', async ({ mount, page }) => {
  const hub = await open(page, {
    state: paused({ timer: { state: 'paused', elapsedMs: 1_560_000 } }),
  });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-timer')).toHaveAttribute('data-tone', 'amber');
  await expect(page.getByTestId('speaker-time-left')).toHaveText('4:00 left');

  hub.pushState(paused({ seq: 50, timer: { state: 'paused', elapsedMs: 1_842_000 } }));
  await expect(page.getByTestId('speaker-timer')).toHaveAttribute('data-tone', 'red');
  await expect(page.getByTestId('speaker-time-left')).toHaveText('0:42 over');
});

// A fake Screen Wake Lock that counts what the page asks for and lets go of.
async function stubWakeLock(page: Page) {
  await page.addInitScript(() => {
    const counts = { requests: 0, releases: 0 };
    Object.assign(window, { wakeLockCounts: counts });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async (type: string) => {
          counts.requests += 1;
          const sentinel = Object.assign(new EventTarget(), {
            type,
            released: false,
            release: async () => {
              if (sentinel.released) return;
              sentinel.released = true;
              counts.releases += 1;
              sentinel.dispatchEvent(new Event('release'));
            },
          });
          return sentinel;
        },
      },
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { wakeLockCounts: object }).wakeLockCounts);
}

test('the screen wake lock is held while live and released when the connection drops', async ({
  mount,
  page,
}) => {
  const counts = await stubWakeLock(page);
  const hub = await open(page, { state: paused(), holdJoin: true });
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  await expect.poll(counts).toEqual({ requests: 0, releases: 0 });
  hub.releasePresentationJoins();
  await live(page);
  await expect.poll(counts).toEqual({ requests: 1, releases: 0 });

  hub.drop();

  await expect(page.getByTestId('speaker-reconnecting')).toBeVisible();
  await expect.poll(counts).toEqual({ requests: 1, releases: 1 });
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();
  await live(page);
  await expect.poll(counts).toEqual({ requests: 2, releases: 1 });
});

test('speaker mode without a wake lock still runs', async ({ mount, page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined }),
  );
  await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-next')).toBeEnabled();
});

test('speaker mode screenshot at phone size', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-page')).toHaveScreenshot('speaker-mode.png');
});

test('a failed re-read after the deck goes live or ends shows a message, and the next one clears it', async ({
  mount,
  page,
}) => {
  let failing = false;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${presenterPath}`, (r) =>
    failing ? r.fulfill({ status: 500, json: { error: 'boom' } }) : r.fulfill({ json: view }),
  );
  const hub = await stubDeckHub(page, { presentation: { state: paused() } });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);

  failing = true;
  hub.push({ type: 'liveChanged', deckId });

  await expect(page.getByTestId('speaker-error')).toHaveText(
    "Couldn't load the deck's latest changes.",
  );
  await expect(page.getByTestId('speaker-count')).toHaveText('8 / 16');

  failing = false;
  hub.push({ type: 'liveChanged', deckId });
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

const livePath = `/api/decks/${deckId}/live`;
const lookPath = `/api/decks/${deckId}/look`;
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

// The owner's phone while the deck is live for an audience: GET /live answers, and the presenter view carries the
// deck's join bar as it stands. Returns the PUT /look bodies the page sent.
async function openLive(page: Page, joinBar: () => boolean, lookStatus = 200) {
  const lookBodies: unknown[] = [];
  await stubApi(page, { '/api/me': { json: me }, [livePath]: { json: liveView } });
  await page.route(`**${presenterPath}`, (r) =>
    r.fulfill({
      json: {
        ...view,
        join: { ...view.join, live: true },
        look: { ...view.look, joinBar: joinBar() },
      },
    }),
  );
  await page.route(`**${lookPath}`, (r) => {
    lookBodies.push(r.request().postDataJSON());
    return lookStatus === 200
      ? r.fulfill({ json: {} })
      : r.fulfill({ status: lookStatus, json: { error: 'boom' } });
  });
  const hub = await stubDeckHub(page, {
    presentation: { state: paused() },
    audience: { state: guestView('live').state },
  });
  return { hub, lookBodies };
}

test('Join code is not offered while the deck is not live', async ({ mount, page }) => {
  await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-blackout')).toBeVisible();
  await expect(page.getByTestId('speaker-join-bar')).toHaveCount(0);
});

test('Join code turns the join bar on, and shows it once the deck change comes back', async ({
  mount,
  page,
}) => {
  let on = false;
  const { hub, lookBodies } = await openLive(page, () => on);
  await mount(<AppRoutes />, route);
  await live(page);
  const button = page.getByTestId('speaker-join-bar');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('speaker-now').getByTestId('join-bar')).toHaveCount(0);

  await button.click();
  await expect.poll(() => lookBodies).toEqual([{ chrome: { joinBar: true } }]);
  on = true;
  hub.push({ type: 'deckChanged', deckId });

  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('speaker-now').getByTestId('join-bar')).toBeVisible();

  await button.click();
  await expect.poll(() => lookBodies[1]).toEqual({ chrome: { joinBar: false } });
});

test('Join code follows the join bar turned on from the laptop', async ({ mount, page }) => {
  let on = false;
  const { hub } = await openLive(page, () => on);
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-join-bar')).toHaveAttribute('aria-pressed', 'false');

  on = true;
  hub.push({ type: 'deckChanged', deckId });

  await expect(page.getByTestId('speaker-join-bar')).toHaveAttribute('aria-pressed', 'true');
});

test('a failed Join code tap shows a message and the button stays as it was', async ({
  mount,
  page,
}) => {
  await openLive(page, () => false, 500);
  await mount(<AppRoutes />, route);
  await live(page);

  await page.getByTestId('speaker-join-bar').click();

  await expect(page.getByTestId('speaker-error')).toHaveText(
    "Couldn't change the join code on the screen. Try again.",
  );
  await expect(page.getByTestId('speaker-join-bar')).toHaveAttribute('aria-pressed', 'false');
});

test('screenshot: speaker mode with Join code on, at phone size', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLive(page, () => true);
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId('speaker-join-bar')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('speaker-page')).toHaveScreenshot('speaker-mode-join-code.png');
});

test('SpeakerPage_WhenTheTalkIsSomeoneElsesSharedDeck_ShouldOfferToViewItAndTheirOwnTalks', async ({
  mount,
  page,
}) => {
  await open(page, { state: paused() }, 404);
  await stubApi(page, { [`/api/play/${deckId}`]: { json: { id: deckId, slug: 'ship-smaller' } } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('speaker-not-yours')).toHaveText("This presentation isn't yours.");
  await expect(page.getByTestId('remote-view-deck')).toHaveAttribute(
    'href',
    `/d/${deckId}/ship-smaller`,
  );
  await expect(page.getByTestId('remote-own-talks')).toHaveAttribute('href', '/remote');
});

test('SpeakerPage_WhenTheConnectionComesBack_ShouldClearTheLostConnectionCues', async ({
  mount,
  page,
}) => {
  const hub = await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);

  hub.drop();
  await expect(page.getByTestId('speaker-reconnecting-spinner')).toBeVisible();

  await expect(page.getByTestId('speaker-reconnecting')).toHaveCount(0);
  await live(page);
});

test('SpeakerPage_WhenThePartNameIsLong_ShouldKeepTheCountOnOneLine', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, { state: paused() });
  const long = structuredClone(view);
  long.parts.forEach((part) => (part.name = 'A very long part name that cannot fit '.repeat(3)));
  await stubApi(page, { [presenterPath]: { json: long } });
  await mount(<AppRoutes />, route);
  await live(page);

  const count = (await page.getByTestId('speaker-count').boundingBox())!;
  expect(count.height).toBeLessThan(24);
  const part = (await page.getByTestId('speaker-part').boundingBox())!;
  expect(part.height).toBeLessThan(24);
  expect(part.x + part.width).toBeLessThanOrEqual(320);
});

for (const [width, height] of [
  [844, 390],
  [360, 640],
  [320, 568],
]) {
  test(`SpeakerPage_WhenThePhoneIs${width}x${height}_ShouldKeepNextAndTheNotesOnScreen`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page, { state: paused() });
    await mount(<AppRoutes />, route);
    await live(page);

    const next = (await page.getByTestId('speaker-next').boundingBox())!;
    expect(next.y + next.height).toBeLessThanOrEqual(height);
    const notes = (await page.getByTestId('speaker-notes').boundingBox())!;
    expect(notes.height).toBeGreaterThanOrEqual(100);
    if (width > height) {
      const now = (await page.getByTestId('speaker-now').boundingBox())!;
      expect(now.x + now.width).toBeLessThanOrEqual(next.x);
      expect(now.y + now.height).toBeLessThanOrEqual(height);
    }
  });
}

test('SpeakerPage_WhenTheScreenIsWide_ShouldBeDarkFromEdgeToEdge', async ({ mount, page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);

  expect((await page.getByTestId('speaker-page').boundingBox())!.width).toBe(800);
  expect((await page.getByTestId('speaker-next-row').boundingBox())!.width).toBeLessThanOrEqual(
    448,
  );
});

for (const { width, height, text } of [
  { width: 360, height: 640, text: 200 },
  { width: 844, height: 390, text: 200 },
  { width: 568, height: 320, text: 100 },
]) {
  test(`SpeakerPage_WhenTheConnectionIsLostAt${width}x${height}Text${text}_ShouldKeepNextInView`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const hub = await open(page, { state: paused(), holdJoin: true });
    await mount(<AppRoutes />, route);
    // After open(): the stubbed hub reloads the page, which would drop the text size.
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = `${percent}%`;
    }, text);
    await expect.poll(() => hub.presentationJoins.length).toBe(1);
    hub.releasePresentationJoins();
    await live(page);

    hub.drop();

    await expect(page.getByTestId('speaker-reconnecting')).toContainText(
      'Taps here do nothing until this reconnects.',
    );
    await expect(page.getByTestId('speaker-next')).toBeInViewport({ ratio: 1 });
    // Sideways, the notice sits over the slide's side and leaves the notes theirs.
    if (text === 100) await expect(page.getByTestId('speaker-notes')).toBeInViewport();
  });
}

test('screenshot: speaker mode on a phone held sideways', async ({ mount, page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, { state: paused() });
  await mount(<AppRoutes />, route);
  await live(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId('speaker-page')).toHaveScreenshot('speaker-mode-sideways.png');
});

test('a move that failed does not hide why a quick poll action was refused', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PHONE.viewport);
  await page.clock.install();
  const quick = await quickPollHarness(page, { screen: 'remote' });
  await mount(<AppRoutes />, quick.route);
  await quick.ready();
  quick.hub.fail('UpdatePresentation', 'boom');
  await page.getByTestId('speaker-next').click();
  const error = page.getByTestId('speaker-error');
  await expect(error).toHaveText("That didn't reach the talk, so nothing changed. Try again.");

  // Asked from the laptop, then closed here and refused.
  quick.push(quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }));
  quick.refuse('close', 'wrong_phase');
  const close = page.getByTestId(QUICK_STRIP_TEST_IDS.close);
  // Past the time the strip ignores taps for as it appears.
  await expect(close).toBeVisible();
  await page.clock.runFor(600);
  await close.click();

  await expect(error).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.wrong_phase);
});

test('a move that fails behind the Ask the room sheet can still be read after a tile', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PHONE.viewport);
  const quick = await quickPollHarness(page, { screen: 'remote', holdUpdates: true });
  await mount(<AppRoutes />, quick.route);
  await quick.ready();
  await page.getByTestId('speaker-next').click();
  await expect.poll(() => quick.hub.updates.length).toBe(1);
  await page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk).click();
  await expect(page.getByTestId(QUICK_POLL_TEST_IDS.sheet)).toBeVisible();
  quick.hub.releaseUpdates('boom');
  const error = page.getByTestId('speaker-error');
  await expect(error).toBeVisible();

  await page.getByTestId(askTileTestId('yesNo')).click();
  await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toBeVisible();
  await expect(error).toHaveText("That didn't reach the talk, so nothing changed. Try again.");
});
