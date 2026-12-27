import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { QA_PANEL_TEST_IDS } from '../../qa/testIds';
import { presenterView } from '../../test-support/fixtures/presenting';
import { quizControlView } from '../../test-support/fixtures/quizStates';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { expectTouchSize, fontsLoaded } from '../../test-support/phone';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { pushQaControl, stubQaControlApi } from '../../test-support/stubQaControlApi';
import { PHONE_SIZES, TABLET_SIZES } from '../../test-support/tabletSizes';
import { QUIZ_PANEL_TEST_IDS } from '../../quiz/presenter/testIds';

// The box a tablet's open panels share: where it is scrolled to when the presenter opens the questions, and what moves it.

test.use({ hasTouch: true });

const deckId = presenterView().id;
// The two lowest tablets: an open Duo held sideways, and the smallest screen the rule calls a tablet.
const LOW = { duoSideways: TABLET_SIZES.duoSideways, smallest: { width: 600, height: 481 } };
const POLL_SLIDE = 9;

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

async function open(mount: Mount, page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  const window = await openPresenterWindow(page, { longNotes: true, live: true });
  const qa = await stubQaControlApi(page, deckId);
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('live-chip-count')).toHaveText('7 joined');
  await fontsLoaded(page);
  const toSlide = (slide: number) =>
    window.hub.pushState({ ...window.state, seq: undefined, slide });
  return { ...window, qa, toSlide };
}

const panelsBox = (page: Page) => page.getByTestId(POLL_PANEL_TEST_IDS.panel).locator('xpath=..');

// How far the questions' heading is below the top of the box.
const headingOffset = (page: Page) =>
  page.getByTestId(QA_PANEL_TEST_IDS.panel).evaluate((el) => {
    const heading = el.querySelector('h2')!;
    return heading.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top;
  });

// Everything that is scrolled, the page itself included.
const scrolled = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => el.scrollTop !== 0 || el.scrollLeft !== 0)
      .map((el) => `${el.dataset.testid ?? el.tagName} ${Math.round(el.scrollTop)}`),
  );

const boxTop = (page: Page) => panelsBox(page).evaluate((el) => Math.round(el.scrollTop));

// The box may be on its way: a frame or two of nothing moving first.
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );

for (const [name, size] of Object.entries(LOW)) {
  test(`Questions_WhenOpenedUnderAPollAt${name}_ShouldScrollOnlyThePanelsToTheirHeading`, async ({
    mount,
    page,
  }) => {
    const { toSlide } = await open(mount, page, size);
    toSlide(POLL_SLIDE);
    const close = page.getByTestId(POLL_PANEL_TEST_IDS.close);
    await expect(close).toBeInViewport({ ratio: 1 });
    await page.getByTestId('presenter-notes-body').evaluate((el) => el.scrollTo(0, 150));
    const before = await scrolled(page);

    await page.getByTestId('presenter-tool-questions').tap();
    await expect.poll(() => headingOffset(page)).toBeLessThan(1);
    expect(await headingOffset(page)).toBeGreaterThan(-1);
    const top = await boxTop(page);
    expect(top).toBeGreaterThan(0);
    expect((await scrolled(page)).sort()).toEqual([...before, `DIV ${top}`].sort());

    // Both are reached by scrolling the box: Close poll above, the questions below.
    await panelsBox(page).evaluate((el) => el.scrollTo(0, 0));
    await expect(close).toBeInViewport({ ratio: 1 });
    await panelsBox(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(page.getByTestId(QA_PANEL_TEST_IDS.tabOpen)).toBeVisible();

    // And again the next time, from the keyboard.
    await panelsBox(page).evaluate((el) => el.scrollTo(0, 0));
    await page.keyboard.press('q');
    await expect(page.getByTestId(QA_PANEL_TEST_IDS.panel)).toHaveCount(0);
    await page.keyboard.press('q');
    await expect.poll(() => headingOffset(page)).toBeLessThan(1);
  });
}

test('Questions_WhenNotJustOpened_ShouldNotScrollThePanels', async ({ mount, page }) => {
  const { toSlide, hub, qa } = await open(mount, page, LOW.duoSideways);
  await page.getByTestId('presenter-tool-questions').tap();
  await expect(page.getByTestId(QA_PANEL_TEST_IDS.tabOpen)).toBeVisible();

  // A poll opens above them.
  toSlide(POLL_SLIDE);
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toBeVisible();
  await panelsBox(page).evaluate((el) => el.scrollTo(0, 0));
  await settle(page);

  // A question arrives.
  const view = qa.control();
  const first = view.questions[0];
  pushQaControl(hub, {
    ...view,
    seq: view.seq + 1,
    questions: [...view.questions, { ...first, number: 99, text: 'And the newest one?' }],
    counts: { ...view.counts, open: view.counts.open + 1 },
  });
  await expect(page.getByText('And the newest one?')).toHaveCount(1);
  await settle(page);
  expect(await boxTop(page)).toBe(0);

  // The screen turns, folds to a phone's size, where the panels have no box, and opens again.
  for (const size of [
    TABLET_SIZES.ipad11Upright,
    TABLET_SIZES.ipad11Sideways,
    PHONE_SIZES.duoCover,
    LOW.duoSideways,
  ]) {
    await page.setViewportSize(size);
    await settle(page);
    expect(await boxTop(page), `${size.width}`).toBe(0);
  }

  // The poll closes.
  await page.getByTestId(POLL_PANEL_TEST_IDS.close).tap();
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.newRound)).toBeVisible();
  await settle(page);
  expect(await boxTop(page)).toBe(0);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`Questions_WhenOpenedWithMotion_${reducedMotion}_ShouldScrollAccordingly`, async ({
    mount,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const { toSlide } = await open(mount, page, LOW.duoSideways);
    toSlide(POLL_SLIDE);
    await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toBeVisible();
    // Every place the box is drawn at on its way.
    await panelsBox(page).evaluate((el) => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      el.addEventListener('scroll', () => seen.push(Math.round(el.scrollTop)));
    });

    await page.getByTestId('presenter-tool-questions').tap();
    await expect.poll(() => headingOffset(page)).toBeLessThan(1);
    await settle(page);
    const places = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    const steps = new Set(places).size;
    if (reducedMotion === 'reduce') expect(steps).toBe(1);
    else expect(steps).toBeGreaterThan(1);
  });
}

const ANSWERS_SLIDE = 7;

// An open question of open answers, on its slide.
const answers = (page: Page) =>
  page.route('**/api/decks/*/slides/*/response', (route) =>
    route.request().url().includes(`/slides/${ANSWERS_SLIDE}/`)
      ? route.fulfill({
          json: {
            kind: 'open-text',
            phase: 'open',
            round: 'round_1',
            number: 1,
            revision: 4,
            results: 'live',
            opens: 'arrival',
            revealed: true,
            guests: 3,
            entries: [1, 2, 3].map((number) => ({
              number,
              text: `Answer ${number}`,
              hidden: false,
            })),
          },
        })
      : route.fulfill({ status: 404, json: {} }),
  );

const ROUNDS = [
  { kind: 'poll', says: 'Poll open', slide: POLL_SLIDE, testId: POLL_PANEL_TEST_IDS.panel },
  { kind: 'answers', says: 'Answers open', slide: ANSWERS_SLIDE, testId: OPEN_PRESENTER_IDS.panel },
  { kind: 'quiz', says: 'Quiz open', slide: POLL_SLIDE, testId: QUIZ_PANEL_TEST_IDS.panel },
];

const wayBack = (page: Page) => page.getByTestId('presenter-panel-open');

// The box the button and the questions are in, whatever panel is above them.
const boxOfQuestions = (page: Page) =>
  page.getByTestId(QA_PANEL_TEST_IDS.panel).locator('xpath=..');

// Whether the button lies over any of the words of the questions' heading, or over its tabs and sort.
const covered = (page: Page) =>
  wayBack(page).evaluate((button, testId) => {
    const b = button.getBoundingClientRect();
    const panel = document.querySelector(`[data-testid="${testId}"]`)!;
    const words = document.createRange();
    words.selectNodeContents(panel.querySelector('h2')!);
    const under = [
      words.getBoundingClientRect(),
      ...[...panel.querySelectorAll('h2 ~ div button, h2 ~ div select')].map((el) =>
        el.getBoundingClientRect(),
      ),
    ];
    return under.filter(
      (it) => it.left < b.right && it.right > b.left && it.top < b.bottom && it.bottom > b.top,
    ).length;
  }, QA_PANEL_TEST_IDS.panel);

for (const round of ROUNDS) {
  for (const [name, size] of Object.entries(LOW)) {
    test(`PanelButton_WhenTheOpen_${round.kind}_IsScrolledPastAt${name}_ShouldTakeThePresenterBack`, async ({
      mount,
      page,
    }) => {
      const { toSlide } = await open(mount, page, size);
      if (round.kind === 'answers') await answers(page);
      if (round.kind === 'quiz')
        await stubPollControlApi(page, deckId, {
          polls: [quizControlView('open', { slide: POLL_SLIDE })],
        });
      toSlide(round.slide);
      const panel = page.getByTestId(round.testId);
      await expect(panel).toBeVisible();
      await expect(wayBack(page)).toHaveCount(0);

      await page.getByTestId('presenter-tool-questions').tap();

      await expect(wayBack(page)).toHaveAccessibleName(round.says);
      await expect.poll(() => headingOffset(page)).toBeLessThan(1);
      await expectTouchSize(wayBack(page));
      await expect(wayBack(page)).not.toBeFocused();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(wayBack(page)).toBeInViewport({ ratio: 1 });
      expect(await covered(page)).toBe(0);

      // With a part of the panel back in the box, there is no button.
      await boxOfQuestions(page).evaluate((el) => el.scrollBy(0, -20));
      await expect(wayBack(page)).toHaveCount(0);
      await boxOfQuestions(page).evaluate((el) => el.scrollBy(0, 20));
      await expect(wayBack(page)).toBeVisible();

      await wayBack(page).tap();

      await expect(wayBack(page)).toHaveCount(0);
      await expect.poll(() => boxOfQuestions(page).evaluate((el) => el.scrollTop)).toBe(0);
      await expect(panel).toBeFocused();
    });
  }
}

test('PanelButton_WhenTheRoundIsNotOpen_ShouldNotBeDrawn', async ({ mount, page }) => {
  const { toSlide } = await open(mount, page, LOW.duoSideways);
  toSlide(POLL_SLIDE);
  await page.getByTestId(POLL_PANEL_TEST_IDS.close).tap();
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.newRound)).toBeVisible();

  await page.getByTestId('presenter-tool-questions').tap();

  await expect.poll(() => headingOffset(page)).toBeLessThan(1);
  await settle(page);
  await expect(wayBack(page)).toHaveCount(0);
});

test.describe('with a mouse', () => {
  test.use({ hasTouch: false });

  test('PanelButton_WhenUsedWithAMouse_ShouldNotBeDrawn', async ({ mount, page }) => {
    const { toSlide } = await open(mount, page, { width: 1280, height: 500 });
    toSlide(POLL_SLIDE);
    await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toBeVisible();
    await page.getByTestId('presenter-tool-questions').click();
    await expect(page.getByTestId(QA_PANEL_TEST_IDS.panel)).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settle(page);

    await expect(wayBack(page)).toHaveCount(0);
  });
});
