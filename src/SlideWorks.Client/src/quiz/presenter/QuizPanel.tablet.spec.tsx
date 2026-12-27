import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import type { PresenterSlide } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import type { PollControlView } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { presenterView } from '../../test-support/fixtures/presenting';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { expectAllInside, expectFingerControls } from '../../test-support/panelControls';
import { fontsLoaded } from '../../test-support/phone';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { stubQuizApi } from '../../test-support/stubQuizApi';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { QUIZ_PANEL_STAGE_TEST_IDS as STAGE } from './panel/testIds';
import { QuizShowProvider } from './QuizShow';
import { QUIZ_CONFIRM_TEST_IDS as CONFIRM, QUIZ_PANEL_TEST_IDS as IDS } from './testIds';

// The quiz panel on a tablet: finger-sized controls, and what runs the quiz at the foot of the low box it scrolls in.

test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Upright });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const DECK = 'deck-1';
const QUIZ = 4;
const LONG_NAME = 'Maximiliana'.repeat(4).slice(0, 40);
const PLAYERS = {
  players: Array.from({ length: 24 }, (_, i) => ({
    player: `p-${i}`,
    name: i === 0 ? LONG_NAME : `Player number ${i}`,
  })),
  more: 14,
};

const SLIDES = [1, 2, 3, 4].map(
  (number) =>
    (number === QUIZ
      ? { number, layout: 'quiz', slots: SLOTS }
      : { number, layout: 'poll', slots: {} }) as PresenterSlide,
);

// Before start, question open, closed, answer shown, standings and winners, with the quiz's step.
const STATES: [QuizSample, number][] = [
  ['startNamed', 0],
  ['open', 1],
  ['closedAnswered', 1],
  ['shownRight', 1],
  ['boardUp', 2],
  ['winnersDone', 7],
];

function quiz(sample: QuizSample, step: number, slide = QUIZ): PollControlView {
  const sent = quizControlView(sample, { slide, seq: 100 });
  return { ...sent, quiz: { ...sent.quiz!, step, of: 2 } };
}

const panel = (view: PollControlView, width: number, height?: number) => (
  <div
    style={{ width, height }}
    className="flex flex-col overflow-y-auto bg-[#0a0e16] text-[13px] text-[#e2e8f0]"
  >
    <PollControlLive deckId={DECK} slide={QUIZ}>
      <QuizShowProvider
        slides={SLIDES}
        slide={QUIZ}
        step={view.quiz!.step}
        toStep={() => undefined}
      >
        <PollPanel deckId={DECK} />
      </QuizShowProvider>
    </PollControlLive>
  </div>
);

async function open(
  page: Page,
  mount: Mount,
  [sample, step]: [QuizSample, number],
  width = 420,
  height?: number,
) {
  const view = quiz(sample, step);
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollControlApi(page, DECK, { polls: [view] });
  const api = await stubQuizApi(page, {
    deckId: DECK,
    slide: QUIZ,
    control: view,
    players: PLAYERS,
  });
  await mount(panel(view, width, height));
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.state)).toBeVisible();
  return api;
}

// The names are listed on the start screen, and behind their button on every other.
async function showNames(page: Page) {
  const toggle = page.getByTestId(STAGE.namesToggle);
  if ((await toggle.count()) > 0) await toggle.tap();
  await expect(page.getByTestId(STAGE.remove).first()).toBeVisible();
}

const buttonsOf = (page: Page) =>
  page
    .getByTestId(IDS.panel)
    .locator(
      'button[data-testid^="quiz-panel-"]:not([data-testid="quiz-panel-names"]):not([data-testid="quiz-panel-remove"])',
    );

// The box the panel scrolls in.
const scroll = (page: Page, top: number) =>
  page.getByTestId(IDS.panel).evaluate((el, to) => {
    const box = el.parentElement!;
    box.scrollTop = to;
    return box.scrollHeight - box.clientHeight;
  }, top);

const footOf = (buttons: Locator) => buttons.first().locator('xpath=../../..');

for (const state of STATES) {
  test(`QuizPanel_WhenOnATablet_ShouldHaveFingerSizedControls_${state[0]}`, async ({
    mount,
    page,
  }) => {
    await open(page, mount, state);
    await showNames(page);
    if (state[0] === 'winnersDone') await expect(page.getByTestId(STAGE.results)).toBeVisible();
    await expectFingerControls(page.getByTestId(IDS.panel));
    for (const link of await page.getByTestId(IDS.panel).getByRole('link').all())
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test(`QuizPanel_WhenOnATablet_ShouldNameNoKeyAndScrollNoListInside_${state[0]}`, async ({
    mount,
    page,
  }) => {
    await open(page, mount, state);
    await showNames(page);
    await expect(page.getByTestId(IDS.keys)).toHaveCount(0);
    const scrollers = await page
      .getByTestId(IDS.panel)
      .evaluate((el) =>
        [...el.querySelectorAll('*')]
          .filter((child) => /auto|scroll/.test(getComputedStyle(child).overflowY))
          .map((child) => child.textContent),
      );
    expect(scrollers).toEqual([]);
  });

  test(`QuizPanel_WhenPanelIs276PxWide_ShouldCutNothingOff_${state[0]}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 600, height: 481 });
    await open(page, mount, state, 276);
    await showNames(page);
    await expect(page.getByTitle(LONG_NAME, { exact: true })).toBeVisible();
    await expectFingerControls(page.getByTestId(IDS.panel));
    await expectAllInside(page.getByTestId(IDS.panel));
  });
}

test('QuizPanel_WhenARefusedCallsReasonShows_ShouldKeepItAndTheButtonsAtTheFoot', async ({
  mount,
  page,
}) => {
  const api = await open(page, mount, ['open', 1], 420, 300);
  await showNames(page);
  api.refuse('close', 'forbidden');
  await page.getByTestId(IDS.close).tap();
  const error = page.getByTestId(IDS.error);
  await expect(error).toBeVisible();
  for (const top of [0, 100_000]) {
    expect(await scroll(page, top)).toBeGreaterThan(0);
    await expect(error, `${top}`).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(IDS.close), `${top}`).toBeInViewport({ ratio: 1 });
  }
});

// Scrolls the box, as a finger would, until the part is at its top, and says whether nothing lies over it there.
const reached = (part: Locator) =>
  part.evaluate((el) => {
    const box = el.closest('section')!.parentElement!;
    box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 4;
    const { left, top, bottom, height } = el.getBoundingClientRect();
    const within = bottom <= box.getBoundingClientRect().bottom + 0.5;
    return within && el.contains(document.elementFromPoint(left + 8, top + height / 2));
  });

test('QuizPanel_WhenThePanelIsLowerThanItsFoot_ShouldStillReachTheFirstButton', async ({
  mount,
  page,
}) => {
  await open(page, mount, ['open', 1], 420, 56);
  const first = buttonsOf(page).first();
  await expect(first).toBeVisible();
  await expect.poll(() => reached(first)).toBe(true);
  // And the foot covers nothing above it.
  await expect.poll(() => reached(page.getByTestId(STAGE.answered))).toBe(true);
});

test('QuizPanel_WhenAControlUnderTheFootTakesFocus_ShouldScrollItClear', async ({
  mount,
  page,
}) => {
  await open(page, mount, ['startNamed', 0], 420, 300);
  const remove = page.getByTestId(STAGE.remove).nth(12);
  await expect(remove).toBeAttached();
  // Puts the button just behind the foot, inside the box.
  await remove.evaluate((el) => {
    const box = el.closest('section')!.parentElement!;
    box.scrollTop += el.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
  });
  await remove.focus();
  const button = (await remove.boundingBox())!;
  const foot = footOf(buttonsOf(page));
  expect(button.y + button.height).toBeLessThanOrEqual((await foot.boundingBox())!.y);
  const solid = await foot.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(solid).toBe('rgb(17, 24, 39)');
});

// The presenter window with the quiz on slide 9.
async function openWindow(page: Page, mount: Mount, [sample, step]: [QuizSample, number]) {
  const base = presenterView();
  const view = {
    ...base,
    slides: base.slides.map((slide) =>
      slide.number === 9 ? { ...slide, layout: 'quiz', slots: SLOTS } : slide,
    ) as PresenterSlide[],
  };
  const { hub, state } = await openPresenterWindow(page, { view, longNotes: true, live: true });
  const sent = quiz(sample, step, 9);
  await stubPollControlApi(page, view.id, { polls: [sent] });
  await stubQuizApi(page, { deckId: view.id, slide: 9, control: sent, players: PLAYERS });
  await stubQaControlApi(page, view.id);
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('presenter-notes')).toBeVisible();
  hub.pushState({ ...state, seq: undefined, slide: 9, step });
  await expect(page.getByTestId(IDS.state)).toBeVisible();
}

for (const state of STATES) {
  test(`QuizPanel_WhenItIsLowAndScrolled_ShouldKeepItsButtonsOnScreen_${state[0]}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(TABLET_SIZES.duoSideways);
    await openWindow(page, mount, state);
    await showNames(page);
    for (const size of [TABLET_SIZES.duoSideways, { width: 600, height: 481 }]) {
      await page.setViewportSize(size);
      const buttons = buttonsOf(page);
      await expect(buttons.first()).toBeVisible();
      for (const top of [0, 100_000]) {
        // The box does have to scroll, or this proves nothing.
        expect(await scroll(page, top), `${size.width}`).toBeGreaterThan(0);
        for (const button of await buttons.all())
          await expect(button, `${size.width} ${top}`).toBeInViewport({ ratio: 1 });
      }
    }
  });
}

test('QuizPanel_WhenAnOpenQuizIsScrolledAway_ShouldOfferTheWayBack', async ({ mount, page }) => {
  await page.setViewportSize(TABLET_SIZES.duoSideways);
  await openWindow(page, mount, ['open', 1]);
  await page.getByTestId('presenter-tool-questions').tap();
  const back = page.getByTestId('presenter-panel-open');
  await expect(back).toContainText('Quiz open');
  await back.tap();
  await expect(back).toHaveCount(0);
  await expect(page.getByTestId(IDS.state)).toBeInViewport({ ratio: 1 });
});

test('QuizPanel_WhenItAsks_ShouldShowTheQuestionAndTakeNoSecondTap', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const api = await open(page, mount, ['closedAnswered', 1], 420, 300);
  await page.clock.pauseAt(10_000);
  await page.getByTestId(IDS.replay).tap();
  await expect(page.getByTestId(CONFIRM.dialog)).toBeInViewport({ ratio: 1 });
  // The second tap of a double tap, on whatever the question has put there.
  await page.getByTestId(CONFIRM.yes).tap();
  await expect(page.getByTestId(CONFIRM.dialog)).toBeVisible();
  await page.clock.runFor(600);
  await page.getByTestId(CONFIRM.no).tap();
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  // And after Cancel, on what was under the question. Forced, as a finger doesn't wait for a button to be ready.
  await page.getByTestId(IDS.replay).tap({ force: true });
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  await page.clock.runFor(600);
  // A tap elsewhere, so the next one is not counted as a double tap's second.
  await page.getByTestId(IDS.state).tap();
  await page.getByTestId(IDS.replay).tap();
  await page.clock.runFor(600);
  await page.getByTestId(CONFIRM.yes).tap();
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['replay']);
});
