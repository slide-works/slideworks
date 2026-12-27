import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { QA_PANEL_TEST_IDS, qaPanelRowTestId } from '../../qa/testIds';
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
    // For a moment after the slide changes the notes box is held at the top, so scroll until it stays.
    const body = page.getByTestId('presenter-notes-body');
    await expect(async () => {
      await body.evaluate((el) => el.scrollTo(0, 150));
      await settle(page);
      expect(await body.evaluate((el) => el.scrollTop)).toBe(150);
    }).toPass({ intervals: [200] });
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

const NO_POLL_SLIDE = 1;

const rows = (page: Page) => page.getByTestId(QA_PANEL_TEST_IDS.rows).locator('> li');

// How far a row is below the top of the box.
const rowPlace = (row: Locator) =>
  row.evaluate(
    (el, panel) =>
      el.getBoundingClientRect().top -
      el.closest(`[data-testid="${panel}"]`)!.parentElement!.getBoundingClientRect().top,
    QA_PANEL_TEST_IDS.panel,
  );

// The questions open on a slide, more of them than the box holds, and scrolled so the third row is at its top.
async function readingAQuestion(
  mount: Mount,
  page: Page,
  slide: number,
  anchoring: 'none' | 'auto' = 'none',
) {
  const opened = await open(mount, page, LOW.duoSideways);
  opened.toSlide(slide);
  await page.getByTestId('presenter-tool-questions').tap();
  await expect(rows(page).first()).toBeVisible();
  const view = opened.qa.control();
  const more = [91, 92, 93, 94, 95, 96].map((number) => ({
    ...view.questions[0],
    number,
    votes: 0,
    state: 'open' as const,
    hidden: false,
    onScreen: false,
    text: `Question ${number}?`,
  }));
  const questions = [...view.questions, ...more];
  const counts = { ...view.counts, open: view.counts.open + more.length };
  pushQaControl(opened.hub, { ...view, seq: view.seq + 1, questions, counts });
  await expect(page.getByText('Question 96?')).toHaveCount(1);
  await panelsBox(page).evaluate((el, anchoring) => {
    el.style.overflowAnchor = anchoring;
  }, anchoring);
  // Where the questions open below a poll, the smooth scroll to their heading ends first.
  await expect.poll(() => headingOffset(page)).toBeLessThan(1);
  const id = await rows(page).nth(2).getAttribute('data-testid');
  const row = page.getByTestId(id!);
  const by = await rowPlace(row);
  await panelsBox(page).evaluate((el, by) => el.scrollBy(0, by), by);
  await settle(page);
  expect(Math.abs(await rowPlace(row))).toBeLessThan(1);
  return { ...opened, row, questions, view };
}

const expectInPlace = async (page: Page, row: Locator, place: number) => {
  await settle(page);
  expect(Math.abs((await rowPlace(row)) - place)).toBeLessThan(1);
};

for (const [anchoring, suffix] of [
  ['none', ''],
  ['auto', 'WithAnchoringOn'],
] as const) {
  test(`Panels_WhenThePollAboveGoes_ShouldKeepTheQuestionInPlace${suffix}`, async ({
    mount,
    page,
  }) => {
    const { toSlide, row } = await readingAQuestion(mount, page, POLL_SLIDE, anchoring);
    const [place, top] = [await rowPlace(row), await boxTop(page)];

    toSlide(NO_POLL_SLIDE);
    await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toHaveCount(0);

    await expectInPlace(page, row, place);
    expect(await boxTop(page)).toBeLessThan(top);
  });
}

test('Panels_WhenAPollComesAbove_ShouldKeepTheQuestionInPlace', async ({ mount, page }) => {
  const { toSlide, row } = await readingAQuestion(mount, page, NO_POLL_SLIDE);
  const [place, top] = [await rowPlace(row), await boxTop(page)];

  toSlide(POLL_SLIDE);
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toHaveCount(1);

  await expectInPlace(page, row, place);
  expect(await boxTop(page)).toBeGreaterThan(top);
});

test('Panels_WhenTheQuestionReadIsGone_ShouldKeepTheNextOneInPlace', async ({ mount, page }) => {
  const { hub, row, questions, view } = await readingAQuestion(mount, page, POLL_SLIDE);
  const next = page.getByTestId((await rows(page).nth(3).getAttribute('data-testid'))!);
  const place = await rowPlace(next);
  const gone = await row.getAttribute('data-testid');

  pushQaControl(hub, {
    ...view,
    seq: view.seq + 2,
    questions: questions.filter((q) => qaPanelRowTestId(q.number) !== gone),
  });
  await expect(page.getByTestId(gone!)).toHaveCount(0);

  await expectInPlace(page, next, place);
});

test('Panels_WhenVotesMoveTheFirstQuestionInView_ShouldKeepTheOthersInPlace', async ({
  mount,
  page,
}) => {
  const { hub, row, questions, view } = await readingAQuestion(mount, page, POLL_SLIDE);
  const next = page.getByTestId((await rows(page).nth(3).getAttribute('data-testid'))!);
  const place = await rowPlace(next);
  const voted = await row.getAttribute('data-testid');

  pushQaControl(hub, {
    ...view,
    seq: view.seq + 2,
    questions: questions.map((q) =>
      qaPanelRowTestId(q.number) === voted ? { ...q, votes: 100 } : q,
    ),
  });
  await expect(rows(page).first()).toHaveAttribute('data-testid', voted!);

  await expectInPlace(page, next, place);
});

test('Panels_WhenVotesLiftAQuestionFromBelowTheBox_ShouldKeepTheOneReadInPlace', async ({
  mount,
  page,
}) => {
  const { hub, row, questions, view } = await readingAQuestion(mount, page, POLL_SLIDE);
  const place = await rowPlace(row);
  // Neither in view nor last: the rows under it don't move when it goes.
  const lifted = rows(page).nth(-2);
  await expect(lifted).not.toBeInViewport();
  const voted = await lifted.getAttribute('data-testid');

  pushQaControl(hub, {
    ...view,
    seq: view.seq + 2,
    questions: questions.map((q) =>
      qaPanelRowTestId(q.number) === voted ? { ...q, votes: 100 } : q,
    ),
  });
  await expect(rows(page).first()).toHaveAttribute('data-testid', voted!);

  await expectInPlace(page, row, place);
});

test('Panels_WhenThePollGoesWithTheQuestionsJustShortOfTheTop_ShouldKeepTheFirstInView', async ({
  mount,
  page,
}) => {
  const { toSlide } = await readingAQuestion(mount, page, POLL_SLIDE);
  const questions = page.getByTestId(QA_PANEL_TEST_IDS.panel);
  const by = await rowPlace(questions);
  await panelsBox(page).evaluate((el, by) => el.scrollBy(0, by - 12), by);
  await settle(page);
  expect(Math.abs((await rowPlace(questions)) - 12)).toBeLessThan(1);
  const first = rows(page).first();
  await expect(first).toBeInViewport({ ratio: 1 });

  toSlide(NO_POLL_SLIDE);
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toHaveCount(0);

  await settle(page);
  // Not held to the pixel: the box can't go above its own top, and the heading loses height with no panel above.
  await expect(first).toBeInViewport({ ratio: 1 });
});

test('Panels_WhenAnAnswerArrivesAboveTheQuestions_ShouldKeepHideOnTheSameAnswer', async ({
  mount,
  page,
}) => {
  let count = 5;
  const posted: string[] = [];
  await page.route('**/api/decks/*/slides/*/response**', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') posted.push(new URL(request.url()).pathname);
    return route.fulfill({
      json: {
        kind: 'open-text',
        phase: 'open',
        round: 'round_1',
        number: 1,
        revision: count,
        results: 'live',
        opens: 'arrival',
        revealed: true,
        guests: count,
        entries: Array.from({ length: count }, (_, i) => ({
          number: i + 1,
          text: `Answer ${i + 1}`,
          hidden: false,
        })),
      },
    });
  });
  const { hub, toSlide } = await open(mount, page, { width: 820, height: 1070 });
  toSlide(ANSWERS_SLIDE);
  const hide = page.getByTestId(OPEN_PRESENTER_IDS.hide(2));
  await expect(hide).toBeVisible();
  await page.getByTestId('presenter-tool-questions').tap();
  await expect(rows(page).first()).toBeAttached();
  const panels = page.getByTestId(OPEN_PRESENTER_IDS.panel).locator('xpath=..');
  // The box runs to its heading when the questions open: then the presenter goes back up to the answers.
  await expect.poll(() => headingOffset(page)).toBeLessThan(page.viewportSize()!.height / 4);
  await expect
    .poll(async () => {
      await panels.evaluate((el) => (el.scrollTop = 60));
      await settle(page);
      return panels.evaluate((el) => el.scrollTop);
    })
    .toBe(60);
  // A question shows at the foot of the box, while the answers above it are being read.
  await expect(rows(page).first()).toBeInViewport();
  const { x, y, width, height } = (await hide.boundingBox())!;

  count = 6;
  hub.pushAudienceEvent({
    type: 'openText',
    slide: ANSWERS_SLIDE,
    phase: 'open',
    round: 'round_1',
    number: 1,
    revision: count,
    revealed: true,
    guests: count,
    answers: [],
  });
  await expect(page.getByTestId(OPEN_PRESENTER_IDS.hide(6))).toBeAttached();
  await settle(page);
  await page.touchscreen.tap(x + width / 2, y + height / 2);

  await expect.poll(() => posted).toEqual([expect.stringMatching(/entries\/2\/hide$/)]);
});

test('Panels_WhenTheSortIsChanged_ShouldNotFollowTheQuestion', async ({ mount, page }) => {
  await readingAQuestion(mount, page, POLL_SLIDE);

  // Back up to the tabs: the sort button is at the box's top, the first rows under it.
  const sort = page.getByTestId(QA_PANEL_TEST_IDS.sort);
  const by = await rowPlace(sort);
  await panelsBox(page).evaluate((el, by) => el.scrollBy(0, by), by);
  await sort.tap();
  const newest = page.getByTestId(QA_PANEL_TEST_IDS.sortNewest);
  await expect(newest).toBeVisible();
  await settle(page);
  const top = await boxTop(page);
  expect(top).toBeGreaterThan(0);

  await newest.tap();

  await expect(sort).toHaveAccessibleName('Sort: Newest');
  await settle(page);
  expect(await boxTop(page)).toBe(top);
});

test('Panels_WhenAtTheTop_ShouldShowAPollThatOpens', async ({ mount, page }) => {
  const { toSlide } = await open(mount, page, LOW.duoSideways);
  toSlide(NO_POLL_SLIDE);
  await page.getByTestId('presenter-tool-questions').tap();
  await expect(rows(page).first()).toBeVisible();
  await panelsBox(page).evaluate((el) => {
    el.style.overflowAnchor = 'none';
  });
  await settle(page);
  expect(await boxTop(page)).toBe(0);

  toSlide(POLL_SLIDE);

  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.close)).toBeInViewport({ ratio: 1 });
  await settle(page);
  expect(await boxTop(page)).toBe(0);
});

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
