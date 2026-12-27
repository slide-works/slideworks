import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { GRID_INPUT_TEST_IDS } from '../questions/guest/grid/testIds';
import { GUESS_INPUT_TEST_IDS } from '../questions/guest/guess/testIds';
import { PLACE_PAD_TEST_IDS as PAD } from '../questions/guest/pad/testIds';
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

const SIZES = [
  ['320x568', SMALL_PHONE.viewport],
  ['360x740', PHONE.viewport],
] as const;

// A grid's ideas long enough to take several lines of the stuck words.
function longIdeas(): PollActivity {
  const grid = questionActivity('grid');
  return {
    ...grid,
    options: grid.options.map(
      (_, i) =>
        `Idea ${i + 1}: move the weekly planning meeting to a shared written document first, and only meet when a question is still open`,
    ),
  };
}

// A picture much taller than wide, which takes all the height it is given.
const tallPicture = (page: Page) =>
  page.route('**/api/images/*', (route) =>
    route.fulfill({
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="1000"><rect width="400" height="1000" fill="#e8edf5"/></svg>',
      contentType: 'image/svg+xml',
    }),
  );

// Where the pinned reactions start.
const pinnedTop = async (page: Page) => (await box(id(page, QA_REACTION_ROW_TEST_IDS.row))).y;

// Scrolls the page until the target's top is this far down the screen.
const scrollTo = (target: Locator, y: number) =>
  target.evaluate((el, at) => window.scrollBy(0, el.getBoundingClientRect().top - at), y);

// A finger that goes down, moves up the screen and lifts.
async function swipeUp(page: Page, x: number, from: number, by: number) {
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x, y, id: 0 }],
    });
  await send('touchStart', from);
  for (let step = 1; step <= 10; step++) await send('touchMove', from - (by * step) / 10);
  await send('touchEnd');
}

for (const [name, size] of SIZES) {
  test(`Grid_WhenThePageScrolls_ShouldKeepTheIdeaBeingPlacedInView: ${name}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await guest(page, mount, longIdeas());
    const words = id(page, GRID_INPUT_TEST_IDS.words);
    const pad = id(page, PAD.box);

    await scrollTo(pad, (await box(words)).height);

    expect((await box(words)).y).toBeCloseTo(0, 0);
    await expect(id(page, GRID_INPUT_TEST_IDS.idea)).toBeInViewport({ ratio: 1 });
    const shown = await box(pad);
    expect(shown.y).toBeGreaterThanOrEqual((await box(words)).height - 0.5);
    expect(shown.y + shown.height).toBeLessThanOrEqual(await pinnedTop(page));
  });

  test(`Points_WhenThePageScrolls_ShouldKeepTheTotalInView: ${name}`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await guest(page, mount, questionActivity('points'));
    const last = id(page, POINTS_INPUT_TEST_IDS.option).last().locator('button').last();

    await scrollTo(last, 120);

    await expect(id(page, POINTS_INPUT_TEST_IDS.left)).toBeInViewport({ ratio: 1 });
    expect(await uncovered(id(page, POINTS_INPUT_TEST_IDS.left))).toBe(true);
  });

  test(`Scales_AtTheEndOfTheCard_ShouldLetTheHeadingGo: ${name}`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await guest(page, mount, questionActivity('scales'));
    await page.addStyleTag({ content: 'body { padding-bottom: 100vh }' });
    const ends = id(page, SCALES_TEST_IDS.ends);
    const input = id(page, SCALES_TEST_IDS.input);

    // Only 10 px of the input are left on the screen.
    await input.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - 10));

    const held = await box(ends);
    expect(held.y).toBeLessThan(0);
    expect(held.y + held.height).toBeCloseTo(10, 0);
  });

  for (const type of ['pin', 'grid'] as const) {
    const drag = type === 'pin' ? 'Pin' : 'Grid';
    test(`${drag}_WhenDragged_ShouldNotScrollThePage: ${name}`, async ({ mount, page }) => {
      await page.setViewportSize(size);
      await tallPicture(page);
      await guest(page, mount, questionActivity(type));
      const pad = id(page, PAD.box);
      await scrollTo(pad, 100);
      // Room to scroll on, whatever the card's height.
      await page.addStyleTag({ content: 'body { padding-bottom: 100vh }' });
      const before = await scrollY(page);
      const at = await box(pad);

      await swipeUp(page, at.x + at.width / 2, at.y + 150, 100);

      await expect(
        id(page, type === 'pin' ? PIN_INPUT_TEST_IDS.pin : GRID_INPUT_TEST_IDS.mark),
      ).toBeVisible();
      // A scroll a finger started shows within two frames.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      expect(await scrollY(page)).toBe(before);

      // Just inside the card, left of the pad.
      const card = await box(id(page, CARD.card));
      await swipeUp(page, card.x + 6, at.y + 150, 100);

      await expect.poll(() => scrollY(page)).toBeGreaterThan(before + 30);
    });
  }

  test(`Guess_WhenTheFieldIsFocused_ShouldStayClearOfTheTabs: ${name}`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await guest(page, mount, questionActivity('guess'));
    const field = id(page, GUESS_INPUT_TEST_IDS.field);

    await field.focus();

    await expect(field).toBeInViewport({ ratio: 1 });
    expect(await uncovered(field)).toBe(true);
    const shown = await box(field);
    expect(shown.y + shown.height).toBeLessThanOrEqual(await pinnedTop(page));

    // A keyboard that lies over the page: only the visual viewport gets shorter. The page has room to scroll.
    await page.addStyleTag({ content: 'body { padding-bottom: 100vh }' });
    const height = 200;
    await page.evaluate((to) => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, 'height', { configurable: true, get: () => to });
      viewport.dispatchEvent(new Event('resize'));
    }, height);

    await expect
      .poll(async () => {
        const now = await box(field);
        return now.y + now.height;
      })
      .toBeLessThanOrEqual(height);
    expect((await box(field)).y).toBeGreaterThanOrEqual(0);
  });
}

// In the app on a short phone, the status bar and the pinned tabs leave less than the pad's own height.
async function shortInTheApp(page: Page, mount: Mount, activity: PollActivity) {
  await page.setViewportSize({ width: 320, height: 500 });
  const { hub, api } = await guest(page, mount, activity);
  await setAppBridge(page, true);
  const second: PollActivity = { ...activity, round: 'r2', number: 2 };
  api.setView(unanswered(second));
  hub.pushActivity(second);
  await expect(id(page, CARD.round)).toHaveText('Round 2');
}

// Between the status bar and the pinned reactions.
const openScreen = async (page: Page) => (await pinnedTop(page)) - 64;

test('Grid_WhenTheScreenIsShort_ShouldFitThePadAndTheWordsAboveTheTabs', async ({
  mount,
  page,
}) => {
  await shortInTheApp(page, mount, longIdeas());
  const words = id(page, GRID_INPUT_TEST_IDS.words);

  await expect
    .poll(async () => (await box(words)).height + (await box(id(page, PAD.box))).height)
    .toBeLessThanOrEqual(await openScreen(page));
});

test('Pin_WhenTheScreenIsShort_ShouldFitThePictureAndTheHintAboveTheTabs', async ({
  mount,
  page,
}) => {
  await tallPicture(page);
  await shortInTheApp(page, mount, questionActivity('pin'));
  const hint = id(page, PIN_INPUT_TEST_IDS.hint);
  await expect
    .poll(async () => (await box(hint)).height + (await box(id(page, PAD.box))).height)
    .toBeLessThanOrEqual(await openScreen(page));
});

test('QuestionTypes_InTwoPanes_ShouldBeAsToday', async ({ mount, page }) => {
  await page.setViewportSize({ width: 890, height: 626 });
  await guest(page, mount, longIdeas());
  const words = id(page, GRID_INPUT_TEST_IDS.words);
  await expect(words).toHaveCSS('top', '0px');

  // The pad gives way to the words in the card's own box, not in the screen.
  const card = await id(page, CARD.scroll).evaluate((el) => el.clientHeight);
  const height = Math.ceil((await box(words)).height);
  const width = Math.max(176, Math.min(240, card - height));
  await expect.poll(async () => (await box(id(page, PAD.box))).width).toBeCloseTo(width, 0);
});
