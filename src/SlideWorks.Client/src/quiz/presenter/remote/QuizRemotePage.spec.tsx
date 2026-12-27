import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { SLOTS } from '../../../test-support/fixtures/layoutSlots/quiz';
import { presentationState, presenterView } from '../../../test-support/fixtures/presenting';
import type { QuizSample } from '../../../test-support/fixtures/quizStates';
import { me } from '../../../test-support/fixtures/screens';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../../test-support/stubPollControlApi';
import { stubQuizApi } from '../../../test-support/stubQuizApi';
import { view } from '../standingsSpec.helpers';
import { QUIZ_STRIP_TEST_IDS as STRIP } from '../testIds';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// The strip on the whole remote page, where what is under the fold of a small phone shows.
const deck = presenterView();
const SLIDE = 8;
deck.slides[SLIDE - 1] = { ...deck.slides[SLIDE - 1], layout: 'quiz', slots: SLOTS };

const route = { hooksConfig: { route: `/remote/${deck.id}` } };

async function open(page: Page, sample: QuizSample, step: number) {
  const shown = { ...view(sample, step), slide: SLIDE };
  await page.route(`**${deck.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deck.id}/presenter`]: { json: deck },
  });
  await stubDeckHub(page, {
    presentation: {
      state: presentationState({
        slide: SLIDE,
        step,
        timer: { state: 'paused', elapsedMs: 760000 },
      }),
    },
    audience: { state: guestView('live').state },
  });
  await stubPollControlApi(page, deck.id, { polls: [shown] });
  return stubQuizApi(page, { deckId: deck.id, slide: SLIDE, control: shown });
}

// The strip starts folded to one line.
const unfold = (page: Page) => page.getByTestId(STRIP.fold).click();

const whole = async (page: Page, id: string) =>
  expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });

for (const [width, height] of [
  [360, 640],
  [320, 568],
  [320, 640],
] as const) {
  test.describe(`at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('has Close question and Add 10 seconds whole in view, in one row', async ({
      mount,
      page,
    }) => {
      await open(page, 'open', 1);
      await mount(<AppRoutes />, route);
      await unfold(page);
      await whole(page, STRIP.close);
      await whole(page, STRIP.time);
      const close = (await page.getByTestId(STRIP.close).boundingBox())!;
      const time = (await page.getByTestId(STRIP.time).boundingBox())!;
      expect(time.y).toBe(close.y);
      expect(time.x + time.width).toBeLessThan(close.x);
      expect(Math.min(close.height, time.height)).toBeGreaterThanOrEqual(48);
    });
  });
}

test.describe('at 360x640', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('shows a failed press over the slide preview, without moving a button', async ({
    mount,
    page,
  }) => {
    const api = await open(page, 'open', 1);
    api.drop('close');
    await mount(<AppRoutes />, route);
    await unfold(page);
    await whole(page, STRIP.close);
    // Opening holds presses off for a moment.
    await expect(page.getByTestId(STRIP.close)).not.toHaveAttribute('aria-disabled');
    const before = await page.getByTestId(STRIP.close).boundingBox();

    await page.getByTestId(STRIP.close).click();

    await expect(page.getByTestId(STRIP.error)).toHaveText(
      "Couldn't close the question. Check your connection and try again.",
    );
    await whole(page, STRIP.error);
    expect(await page.getByTestId(STRIP.close).boundingBox()).toEqual(before);
    // A press that reaches it: nothing covers the message.
    await page.getByRole('button', { name: 'Dismiss this message' }).click();
    await expect(page.getByTestId(STRIP.error)).toHaveCount(0);
    await expect(page.getByTestId(STRIP.strip)).toBeFocused();
  });

  test('wraps a long name in the remote list', async ({ mount, page }) => {
    await open(page, 'open', 1);
    const name = 'W'.repeat(20);
    await page.route(/\/quiz\/8\/players$/, (r) =>
      r.fulfill({ json: { players: [{ player: 'p1', name }], more: 0 } }),
    );
    await mount(<AppRoutes />, route);
    await unfold(page);
    await page.getByTestId(IDS.namesToggle).click();
    const text = page.getByTestId(IDS.player).getByText(name);
    await expect(text).toBeVisible();
    expect(await text.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    const list = page.getByRole('group', { name: 'Names' });
    expect(await list.evaluate((el) => getComputedStyle(el).maxHeight)).toBe('384px');
  });
});

test.describe('at 390x664 with touch', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  for (const [sample, button] of [
    ['waiting', STRIP.start],
    ['open', STRIP.time],
  ] as const) {
    test(`QuizStrip_WhenTheLineIsTappedTwice_ShouldSendNothing (${sample})`, async ({
      mount,
      page,
    }) => {
      const api = await open(page, sample, 1);
      await page.clock.install();
      await mount(<AppRoutes />, route);
      const line = page.getByTestId(STRIP.fold);
      await expect(line).toHaveAttribute('aria-expanded', 'false');
      // An iPhone is taken to count each tap as a first one, where Chromium counts a double tap.
      await page.evaluate(() =>
        document.addEventListener(
          'click',
          (event) => Object.defineProperty(event, 'detail', { get: () => 1 }),
          true,
        ),
      );
      const box = (await line.boundingBox())!;
      // Left of the middle, where a button is in both states.
      const spot = [box.x + box.width / 4, box.y + box.height / 2] as const;

      await page.touchscreen.tap(...spot);
      await expect(page.getByTestId(button)).toBeVisible();
      await page.clock.runFor(400);
      // The page has scrolled: the button is now where the line was.
      const under = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.dataset.testid,
        spot,
      );
      expect(under).toBe(button);
      await page.touchscreen.tap(...spot);

      // Nothing was sent; past the hold, a press is.
      await page.clock.runFor(600);
      expect(api.calls.map((call) => call.call)).toEqual([]);
      await page.getByTestId(button).click();
      await expect.poll(() => api.calls.length).toBe(1);
    });
  }
});
