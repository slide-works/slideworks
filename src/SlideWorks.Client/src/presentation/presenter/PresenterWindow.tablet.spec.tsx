import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import type { PresenterSlide } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { QUIZ_PANEL_TEST_IDS } from '../../quiz/presenter/testIds';
import { captionsState } from '../../test-support/fixtures/captions';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { presenterView } from '../../test-support/fixtures/presenting';
import { quizControlView } from '../../test-support/fixtures/quizStates';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { fontsLoaded } from '../../test-support/phone';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { stubQuizApi } from '../../test-support/stubQuizApi';
import { TABLET_SIZES } from '../../test-support/tabletSizes';

// The finished tablet presenter window as a whole (SW-2032).

const deck = presenterView();
const deckId = deck.id;
const QUIZ_SLIDE = 9;

type Size = { width: number; height: number };
type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type Options = { size?: Size; live?: boolean; holdJoin?: boolean; quiz?: boolean };

// The smallest screen the rule calls a tablet, and the folds that are short of room.
const SMALLEST = { width: 600, height: 481 };
const GROUPS = {
  iPads: Object.entries(TABLET_SIZES).filter(([name]) => name.startsWith('ipad')),
  androidAndFolds: Object.entries(TABLET_SIZES).filter(([name]) => !name.startsWith('ipad')),
};

test.use({ hasTouch: true });

async function open(
  mount: Mount,
  page: Page,
  { size = TABLET_SIZES.ipad11Upright, live = true, holdJoin, quiz }: Options = {},
  query = '',
) {
  await page.setViewportSize(size);
  // 256 slides, so that the count is as wide as it gets.
  const view = {
    ...deck,
    slides: Array.from({ length: 256 }, (_, i) => ({
      ...deck.slides[i % deck.slides.length]!,
      number: i + 1,
      ...(quiz && i + 1 === QUIZ_SLIDE ? { layout: 'quiz', slots: SLOTS } : {}),
    })) as PresenterSlide[],
  };
  const window = await openPresenterWindow(page, { view, longNotes: true, live, holdJoin });
  await stubQaControlApi(page, deckId);
  if (quiz) {
    const sent = quizControlView('open', { slide: QUIZ_SLIDE, seq: 100 });
    await stubPollControlApi(page, deckId, { polls: [sent] });
    await stubQuizApi(page, { deckId, slide: QUIZ_SLIDE, control: sent });
  }
  await page.route('**/api/decks/*/slides/7/response', (route) =>
    route.fulfill({
      json: {
        kind: 'open-text',
        phase: 'open',
        round: 'round_1',
        number: 1,
        revision: 4,
        results: 'live',
        opens: 'arrival',
        revealed: true,
        guests: 12,
        entries: [{ number: 1, text: 'An answer', hidden: false }],
      },
    }),
  );
  await mount(<AppRoutes />, {
    hooksConfig: { route: presenterWindowRoute.hooksConfig.route + query },
  });
  if (holdJoin) {
    await expect.poll(() => window.hub.presentationJoins.length).toBe(1);
    window.hub.releasePresentationJoins();
  }
  await expect(page.getByTestId('presenter-notes')).toBeVisible();
  await fontsLoaded(page);
  return window;
}

// The media queries answer, and the window draws itself again, a frame after the size changes.
async function resize(page: Page, size: Size) {
  await page.setViewportSize(size);
  await page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );
}

const rect = async (locator: Locator) => (await locator.boundingBox())!;
const box = (page: Page, testId: string) => rect(page.getByTestId(testId));

const noteLines = (page: Page) =>
  page.getByTestId('presenter-notes-body').evaluate((el) => {
    const style = getComputedStyle(el);
    const inner = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return Math.floor(inner / parseFloat(style.lineHeight));
  });

// All of it is on the screen.
async function expectOnScreen(page: Page, testId: string, what: string) {
  const { width, height } = page.viewportSize()!;
  const it = await box(page, testId);
  expect(Math.min(it.x, it.y), `${what} ${testId}`).toBeGreaterThanOrEqual(0);
  expect(it.x + it.width, `${what} ${testId}`).toBeLessThanOrEqual(width + 0.5);
  expect(it.y + it.height, `${what} ${testId}`).toBeLessThanOrEqual(height + 0.5);
}

const pageExtra = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return [root.scrollHeight - root.clientHeight, root.scrollWidth - root.clientWidth];
  });

for (const [group, sizes] of Object.entries(GROUPS)) {
  test(`Window_WhenOpenedAtEachTabletAndFoldSize_ShouldShowSlideNotesAndNextTogether_${group}`, async ({
    mount,
    page,
  }) => {
    const { hub } = await open(mount, page);
    hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
    await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChip)).toBeVisible();

    for (const [name, size] of sizes) {
      await resize(page, size);
      expect(await pageExtra(page), name).toEqual([0, 0]);
      for (const id of [
        'presenter-now',
        'presenter-next',
        'presenter-notes',
        'presenter-next-button',
        CAPTIONS_TEST_IDS.ccChip,
      ])
        await expectOnScreen(page, id, name);
      expect(await noteLines(page), name).toBeGreaterThanOrEqual(10);
    }
  });
}

type Window = Awaited<ReturnType<typeof open>>;

const MESSAGES: {
  name: string;
  options: Options;
  testId: string;
  show: (window: Window, page: Page) => Promise<void>;
}[] = [
  {
    name: 'reconnecting',
    // The join after the drop is held, so the line stays.
    options: { holdJoin: true },
    testId: 'presenter-reconnecting',
    show: async ({ hub }) => hub.drop(),
  },
  {
    name: 'liveError',
    options: { live: false },
    testId: 'live-chip-error',
    show: async (_, page) => {
      await page.route(`**/api/decks/${deckId}/live`, (route) =>
        route.request().method() === 'GET'
          ? route.fallback()
          : route.fulfill({ status: 500, json: {} }),
      );
      await page.getByTestId('live-chip-go-live').tap();
    },
  },
  {
    name: 'audienceClosed',
    options: {},
    testId: 'presenter-audience-closed',
    show: async ({ hub, state }, page) => {
      const audience = { clientId: 'k-2', role: 'audience' as const, label: 'Projector' };
      hub.pushState({ ...state, seq: undefined, connected: [...state.connected, audience] });
      await expect(page.getByTestId('presenter-no-audience')).toHaveCount(0);
      hub.pushState({ ...state, seq: undefined });
    },
  },
];

for (const message of MESSAGES) {
  test(`Window_WhenAMessageLineShows_ShouldKeepSevenLinesOfNotes_${message.name}`, async ({
    mount,
    page,
  }) => {
    const window = await open(mount, page, message.options);
    await message.show(window, page);
    await expect(page.getByTestId(message.testId)).toBeVisible();

    for (const [name, size] of Object.entries(TABLET_SIZES)) {
      await resize(page, size);
      expect(await pageExtra(page), name).toEqual([0, 0]);
      await expectOnScreen(page, message.testId, name);
      await expectOnScreen(page, 'presenter-next-button', name);
      expect(await noteLines(page), name).toBeGreaterThanOrEqual(7);
    }
  });
}

// What a finger taps, the whole page over, that is under 44 px. A checkbox's or radio's target is its label. What is
// drawn inside a slide is a picture of the slide.
const smallControls = (page: Page) =>
  page.evaluate(() => {
    const all = document.querySelectorAll<HTMLElement>(
      'button, a[href], select, textarea, input, summary, [role="tab"], [role^="menuitem"], [role="switch"], label:has(input[type="checkbox"], input[type="radio"])',
    );
    return [...all]
      .filter((el) => el.closest('.sr-only, [inert], [data-testid="presenter-thumb"]') === null)
      .filter((el) => !el.matches('label input'))
      .filter((el) => el.getClientRects().length > 0)
      .filter((el) => getComputedStyle(el).visibility !== 'hidden')
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.9 || box.height < 43.9)
      .map(({ el, box }) => {
        const name = el.getAttribute('aria-label') ?? el.textContent;
        return `${name} ${Math.round(box.width)}x${Math.round(box.height)}`;
      });
  });

const PANELS: {
  name: string;
  options: Options;
  testId: string;
  show: (window: Window, page: Page) => Promise<void>;
}[] = [
  {
    name: 'poll',
    options: {},
    testId: 'poll-panel-state',
    show: async ({ hub, state }) => hub.pushState({ ...state, seq: undefined, slide: 9 }),
  },
  {
    name: 'answers',
    options: {},
    testId: OPEN_PRESENTER_IDS.panel,
    show: async ({ hub, state }) => hub.pushState({ ...state, seq: undefined, slide: 7 }),
  },
  {
    name: 'questions',
    options: {},
    testId: 'qa-panel',
    show: async (_, page) => page.getByTestId('presenter-tool-questions').tap(),
  },
  {
    name: 'quiz',
    options: { quiz: true },
    testId: QUIZ_PANEL_TEST_IDS.state,
    show: async ({ hub, state }) => hub.pushState({ ...state, seq: undefined, slide: QUIZ_SLIDE }),
  },
];

for (const panel of PANELS) {
  test(`Window_WhenOnATablet_ShouldHaveNoControlUnder44Px_${panel.name}`, async ({
    mount,
    page,
  }) => {
    const window = await open(mount, page, panel.options);
    await panel.show(window, page);
    await expect(page.getByTestId(panel.testId)).toBeVisible();

    for (const [name, size] of Object.entries(TABLET_SIZES)) {
      await resize(page, size);
      expect(await smallControls(page), name).toEqual([]);
    }
    await page.getByTestId('presenter-more').tap();
    await expect(page.getByTestId('presenter-more-close')).toBeVisible();
    for (const [name, size] of Object.entries(TABLET_SIZES)) {
      await resize(page, size);
      expect(await smallControls(page), `${name} More`).toEqual([]);
    }
  });
}

// Root font size 32 px, on the screens where large text leaves the least room.
const LARGE = [
  { name: 'smallest', size: SMALLEST, lines: 3 },
  { name: 'duoSideways', size: TABLET_SIZES.duoSideways, lines: 4 },
  { name: 'duoUpright', size: TABLET_SIZES.duoUpright, lines: 4 },
];

test('Window_At200PercentText_ShouldKeepTheSlideNotesAndNextUsable', async ({ mount, page }) => {
  const { hub, state } = await open(mount, page);
  hub.pushState({ ...state, seq: undefined, slide: 128 });
  await expect(page.getByTestId('presenter-count')).toHaveText('128 / 256');
  const note = await page.getByTestId('presenter-next-note').textContent();
  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

  for (const { name, size, lines } of LARGE) {
    await resize(page, size);
    expect(await pageExtra(page), name).toEqual([0, 0]);
    const picture = await rect(page.getByTestId('presenter-now').locator(':scope > div').first());
    expect(picture.width, name).toBeGreaterThanOrEqual(199.5);
    expect(picture.height, name).toBeGreaterThanOrEqual(112);
    const heading = await rect(page.getByTestId('presenter-now').locator(':scope > h2'));
    expect(heading.height, name).toBeLessThanOrEqual(40);
    expect(await noteLines(page), name).toBeGreaterThanOrEqual(lines);
    // Next is not cut off by its cell, and all of its note is still there to be read out.
    const cut = await page
      .getByTestId('presenter-next')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom - el.parentElement!.getBoundingClientRect().bottom,
      );
    expect(cut, name).toBeLessThanOrEqual(0.5);
    await expectOnScreen(page, 'presenter-next-label', name);
    await expect(page.getByTestId('presenter-next-note')).toHaveText(note!);
    await expectOnScreen(page, 'presenter-next-button', name);
  }
});

// Each part is on the screen, holds what is drawn in it, and lies on no other part.
const misplaced = (page: Page) =>
  page.evaluate((panelId) => {
    const by = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    const parts = ['presenter-now', 'presenter-next', 'presenter-notes', panelId].map((id) => {
      const cell = by(id).parentElement!;
      return { id, cell, at: cell.getBoundingClientRect() };
    });
    return parts.flatMap(({ id, cell, at }, i) => {
      const wrong: string[] = [];
      if (at.left < 0 || at.top < 0 || at.right > innerWidth + 0.5 || at.bottom > innerHeight + 0.5)
        wrong.push(`${id} is off the screen`);
      // The notes and the panels scroll inside their own boxes.
      const drawn = i < 2 ? cell.querySelectorAll(':scope > section > *, h2 > *') : [];
      const spills = [...drawn].some((el) => {
        const it = el.getBoundingClientRect();
        return it.height > 0 && (it.right > at.right + 0.5 || it.bottom > at.bottom + 0.5);
      });
      if (spills) wrong.push(`${id} spills out of its cell`);
      for (const other of parts.slice(i + 1)) {
        const x = Math.min(at.right, other.at.right) - Math.max(at.left, other.at.left);
        const y = Math.min(at.bottom, other.at.bottom) - Math.max(at.top, other.at.top);
        if (x > 0.5 && y > 0.5) wrong.push(`${id} is over ${other.id}`);
      }
      return wrong;
    });
  }, POLL_PANEL_TEST_IDS.panel);

const PANEL_SIZES = [
  { name: 'smallest', size: SMALLEST },
  { name: 'duoSideways', size: TABLET_SIZES.duoSideways },
  { name: 'duoUpright', size: TABLET_SIZES.duoUpright },
  { name: 'ipad11Upright', size: TABLET_SIZES.ipad11Upright },
];

async function expectTappable(button: Locator, what: string) {
  await button.click({ trial: true });
  await expect(button, what).toBeInViewport({ ratio: 0.99 });
}

for (const { name, size } of PANEL_SIZES) {
  test(`Window_At200PercentTextWithAPanelOpen_ShouldKeepItUsable_${name}`, async ({
    mount,
    page,
  }) => {
    const { hub, state } = await open(mount, page, { size });
    hub.pushState({ ...state, seq: undefined, slide: 9 });
    const close = page.getByTestId(POLL_PANEL_TEST_IDS.close);
    await expect(close).toBeVisible();
    await expect(page.getByTestId('presenter-next-label')).toHaveText('slide 10 · deep dive');
    await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
    const panels = page.getByTestId(POLL_PANEL_TEST_IDS.panel).locator('xpath=..');
    const expectRoom = async () => {
      await expect.poll(() => misplaced(page)).toEqual([]);
      expect((await rect(panels)).height).toBeGreaterThanOrEqual(150);
      expect(await pageExtra(page)).toEqual([0, 0]);
    };

    await expectRoom();
    await expectTappable(close, 'Close poll');

    await page.getByTestId('presenter-tool-questions').tap();
    const answer = page.locator('[data-testid^="qa-panel-answer-"]').first();
    await expect(answer).toBeAttached();
    await expectRoom();
    await expectTappable(answer, 'Answer');
  });
}

test('Window_At200PercentTextWithNotesHidden_ShouldKeepNextWide', async ({ mount, page }) => {
  await open(mount, page, { size: TABLET_SIZES.duoUpright });
  await page.getByTestId('presenter-more').tap();
  await page.getByTestId('presenter-tool-notes').tap();
  await page.getByTestId('presenter-more-close').tap();
  await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

  await expect.poll(async () => (await box(page, 'presenter-next')).width).toBeGreaterThan(250);
  await expectOnScreen(page, 'presenter-next', 'duoUpright');
});

test('Window_At200PercentTextOnAClosedFoldable_ShouldKeepTheTimerButtonsInReach', async ({
  mount,
  page,
}) => {
  // The window opened anyway on a phone-sized screen.
  await open(mount, page, { size: { width: 344, height: 882 } }, '?window=1');
  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

  for (const id of ['presenter-timer-pause', 'presenter-timer-reset']) {
    const button = await box(page, id);
    expect(button.x, id).toBeGreaterThanOrEqual(0);
    expect(button.x + button.width, id).toBeLessThanOrEqual(344);
    await page.getByTestId(id).click({ trial: true });
  }
  expect((await pageExtra(page))[1]).toBe(0);
});
