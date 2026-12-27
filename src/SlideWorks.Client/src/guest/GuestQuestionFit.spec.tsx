import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { GRID_INPUT_TEST_IDS } from '../questions/guest/grid/testIds';
import { PIN_INPUT_TEST_IDS } from '../questions/guest/pin/testIds';
import { POINTS_INPUT_TEST_IDS } from '../questions/guest/points/testIds';
import type { GuestPollView, PollActivity } from '../polls/types';
import { QA_REACTION_ROW_TEST_IDS, QA_TABS_TEST_IDS } from '../qa/testIds';
import { SCALES_TEST_IDS, scalesScoreTestId } from '../questions/guest/scales/testIds';
import { QUESTION_CARD_TEST_IDS as CARD } from '../questions/guest/testIds';
import { guestView } from '../test-support/fixtures/guestStates';
import {
  questionActivity,
  questionGuestView,
  questionTally,
} from '../test-support/fixtures/questionStates';
import { setAppBridge } from '../test-support/listen/appBridge';
import { expectNoSidewaysScroll, SMALL_PHONE, PHONE } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { stubPollApi } from '../test-support/stubPollApi';
import { GUEST_TEST_IDS } from './testIds';

// A question on a guest's phone: in one pane the slide above gets small, the page does the scrolling and the reactions
// and tabs stay at the foot of the screen. In two panes the card scrolls in its own box.
const view = guestView('live');
const room = {
  round: 'r1',
  questions: 'open' as const,
  names: true,
  reactions: true,
  listRevision: 1,
};

test.use(PHONE);

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const unanswered = (activity: PollActivity): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
});

async function guest(
  page: Page,
  mount: Mount,
  activity: PollActivity,
  poll = unanswered(activity),
) {
  const current = {
    ...view.state.current!,
    layout: 'poll' as const,
    slots: { question: activity.question, options: activity.options },
  };
  const state = { ...view.state, current, room, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: { ...poll, activity }, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(CARD.card)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length).toBeGreaterThan(0);
  return { hub, api };
}

const id = (page: Page, testId: string) => page.getByTestId(testId);
const slide = (page: Page) => id(page, GUEST_TEST_IDS.slide);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const toBottom = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
const pageOverflow = (page: Page) =>
  page.evaluate(
    () => document.scrollingElement!.scrollHeight - document.scrollingElement!.clientHeight,
  );
const box = async (target: Locator) => (await target.boundingBox())!;
// Nothing lies over the middle of it.
const uncovered = (target: Locator) =>
  target.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return el === top || el.contains(top);
  });
// How many boxes in the card's section scroll up and down by themselves.
const innerScrollers = (page: Page) =>
  id(page, GUEST_TEST_IDS.activity).evaluate(
    (section) =>
      [section, ...section.querySelectorAll('*')].filter(
        (el) =>
          /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight,
      ).length,
  );

for (const type of ['grid', 'points', 'scales'] as const) {
  for (const [name, size] of [
    ['320x568', SMALL_PHONE.viewport],
    ['360x740', PHONE.viewport],
  ] as const) {
    test(`GuestQuestion_WhenOpenInOnePane_ShouldScrollOnlyThePage: ${type} at ${name}`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize(size);
      await guest(page, mount, questionActivity(type));

      expect(await innerScrollers(page)).toBe(0);
      expect(await pageOverflow(page)).toBeGreaterThan(0);
      await expectNoSidewaysScroll(page);
      // Pinned from the start, over the card.
      await expect(id(page, QA_REACTION_ROW_TEST_IDS.row)).toBeInViewport({ ratio: 1 });
      await expect(id(page, QA_TABS_TEST_IDS.bar)).toBeInViewport({ ratio: 1 });
      await toBottom(page);
      await expect(id(page, CARD.send)).toBeInViewport({ ratio: 1 });
      expect(await uncovered(id(page, CARD.send))).toBe(true);
      await expect(id(page, CARD.privacy)).toBeInViewport({ ratio: 1 });
      await expect(id(page, QA_REACTION_ROW_TEST_IDS.row)).toBeInViewport({ ratio: 1 });
      await expect(id(page, QA_TABS_TEST_IDS.bar)).toBeInViewport({ ratio: 1 });
      expect(await uncovered(id(page, QA_TABS_TEST_IDS.questionsTab))).toBe(true);
    });
  }
}

test('GuestQuestion_WhenOpen_ShouldShrinkTheSlideAndGrowItBackWhenItCloses', async ({
  mount,
  page,
}) => {
  const open = questionActivity('scales', { phase: 'open' });
  const { hub, api } = await guest(page, mount, open);
  const heading = id(page, CARD.question);
  const small = await box(slide(page));
  expect(small.height).toBeCloseTo(96, 0);
  expect(small.width / small.height).toBeCloseTo(16 / 9, 2);
  expect(small.x + small.width / 2).toBeCloseTo(180, 0);
  await expect(heading).toBeInViewport({ ratio: 1 });

  const closed: PollActivity = { ...open, phase: 'closed' };
  api.setView(unanswered(closed));
  hub.pushActivity(closed);

  await expect.poll(async () => (await box(slide(page))).width).toBeCloseTo(328, 0);
  await expect(heading).toBeInViewport({ ratio: 1 });
});

test('GuestQuestion_WhenTheSlideGrowsUnderAScrolledPage_ShouldKeepTheHeadingOnScreen', async ({
  mount,
  page,
}) => {
  const open = questionActivity('scales');
  const { hub, api } = await guest(page, mount, open);
  const heading = id(page, CARD.question);
  await page.evaluate(() => window.scrollTo(0, 150));
  await expect(heading).toBeInViewport({ ratio: 1 });

  const closed: PollActivity = { ...open, phase: 'closed' };
  api.setView(unanswered(closed));
  hub.pushActivity(closed);

  await expect.poll(async () => (await box(slide(page))).width).toBeCloseTo(328, 0);
  await expect(heading).toBeInViewport({ ratio: 1 });
});

test('GuestQuestion_WhenResultsArrive_ShouldKeepTheGuestsPlaceAndFocus', async ({
  mount,
  page,
}) => {
  const answered = {
    ...questionGuestView('scales'),
    tally: questionTally('scales', { room: null }),
  };
  const { hub } = await guest(page, mount, questionActivity('scales'), answered);
  await expect(id(page, CARD.sent)).toBeVisible();
  await toBottom(page);
  await id(page, CARD.change).focus();
  const before = await scrollY(page);
  expect(before).toBeGreaterThan(0);

  hub.pushPollTally(questionTally('scales', { answered: 39 }));

  await expect(id(page, CARD.answered)).toHaveText('39 answers so far');
  expect(await scrollY(page)).toBe(before);
  await expect(id(page, CARD.change)).toBeFocused();
});

test('GuestQuestion_WhenANewRoundOpens_ShouldStartAtTheTop', async ({ mount, page }) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const first = questionActivity('scales');
  const { hub, api } = await guest(page, mount, first);
  await toBottom(page);
  await expect(id(page, CARD.question)).not.toBeInViewport();

  const second: PollActivity = { ...first, round: 'r2', number: 2 };
  api.setView(unanswered(second));
  hub.pushActivity(second);

  await expect(id(page, CARD.round)).toHaveText('Round 2');
  await expect(id(page, CARD.question)).toBeInViewport({ ratio: 1 });
  await expect(id(page, CARD.round)).toBeInViewport({ ratio: 1 });
});

test('GuestQuestion_InTwoPanes_ShouldScrollInItsOwnPane', async ({ mount, page }) => {
  await page.setViewportSize({ width: 890, height: 626 });
  await guest(page, mount, questionActivity('grid'));
  const scroller = id(page, CARD.scroll);
  const before = await box(slide(page));

  await expect(scroller).toHaveCSS('overflow-y', 'auto');
  expect(await scroller.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  // The slide keeps its size beside the card.
  expect(before.height).toBeGreaterThan(150);
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await id(page, CARD.send).scrollIntoViewIfNeeded();
  await expect(id(page, CARD.send)).toBeInViewport({ ratio: 1 });
});

test('GuestQuestion_WhenSendIsFocused_ShouldNotSitUnderThePinnedTabs', async ({ mount, page }) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const activity = questionActivity('scales');
  await guest(page, mount, activity);
  for (let i = 0; i < activity.options.length; i++) await id(page, scalesScoreTestId(i, 5)).click();
  const send = id(page, CARD.send);
  await expect(send).toBeEnabled();
  // Send starts just behind the pinned tabs, where a focus that only asks "is it on screen?" would leave it.
  await send.evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().bottom + window.scrollY - window.innerHeight);
  });
  expect(await uncovered(send)).toBe(false);

  await send.focus();

  await expect(send).toBeInViewport({ ratio: 1 });
  expect(await uncovered(send)).toBe(true);
});

test('GuestQuestion_WhenANewRoundOpens_ShouldLeaveRoomForTheStatusBar', async ({ mount, page }) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const first = questionActivity('scales');
  const { hub, api } = await guest(page, mount, first);
  await toBottom(page);

  const second: PollActivity = { ...first, round: 'r2', number: 2 };
  api.setView(unanswered(second));
  hub.pushActivity(second);

  await expect(id(page, CARD.round)).toHaveText('Round 2');
  await expect.poll(async () => (await box(id(page, CARD.card))).y).toBeCloseTo(64, 0);
});

// What each type pins to the top of the screen, and something under it that can be brought into view.
const STUCK = {
  grid: (page: Page) => [id(page, GRID_INPUT_TEST_IDS.words), id(page, CARD.card).locator('input')],
  pin: (page: Page) => [id(page, PIN_INPUT_TEST_IDS.hint), id(page, CARD.card).locator('input')],
  points: (page: Page) => [
    id(page, POINTS_INPUT_TEST_IDS.left).locator('xpath=ancestor::div[1]'),
    id(page, POINTS_INPUT_TEST_IDS.option).locator('button'),
  ],
  scales: (page: Page) => [id(page, SCALES_TEST_IDS.ends), id(page, scalesScoreTestId(1, 1))],
} as const;

for (const type of ['grid', 'pin', 'points', 'scales'] as const) {
  for (const [where, top] of [
    ['InABrowser', 0],
    ['InTheApp', 64],
  ] as const) {
    test(`GuestQuestion_WhenScrolled${where}_ShouldPinTheHeadingClearOfWhatIsAbove: ${type}`, async ({
      mount,
      page,
    }) => {
      const activity = questionActivity(type);
      const { hub, api } = await guest(page, mount, activity);
      // Only after the page has joined the talk as a web page: in the app it would join through the app.
      if (top > 0) await setAppBridge(page, true);
      // A new round draws the card again, with the bridge there.
      const second: PollActivity = { ...activity, round: 'r2', number: 2 };
      api.setView(unanswered(second));
      hub.pushActivity(second);
      await expect(id(page, CARD.round)).toHaveText('Round 2');
      // Room to scroll the heading off the top, however short the card is.
      await page.addStyleTag({ content: 'body { padding-bottom: 100vh }' });
      const [heading, under] = STUCK[type](page);

      await expect(heading!).toHaveCSS('top', `${top}px`);
      await heading!.evaluate((el) =>
        window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY),
      );
      expect((await box(heading!)).y).toBeCloseTo(top, 0);

      // What is brought into view stops under the heading.
      await under!.first().evaluate((el) => el.scrollIntoView());
      const stuck = await box(heading!);
      expect((await box(under!.first())).y).toBeGreaterThanOrEqual(stuck.y + stuck.height - 0.5);
    });
  }
}
