import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { GUEST_RIGHT_PANE_WIDTH } from '@slideworks/core/layout/foldLayout';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS as CAPTIONS } from '../captions/testIds';
import { captionLine, captionsState } from '../test-support/fixtures/captions';
import { guestView, translationsOff } from '../test-support/fixtures/guestStates';
import { guestPoll, pollActivity } from '../test-support/fixtures/pollStates';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { stubPollApi } from '../test-support/stubPollApi';
import { POLL_CARD_TEST_IDS } from '../polls/testIds';
import { QA_REACTION_ROW_TEST_IDS, QA_TABS_TEST_IDS } from '../qa/testIds';
import type { AudienceState } from './audienceEvents';
import type { GuestView } from './guestView';
import { LISTEN_TEST_IDS as LISTEN } from './listen/testIds';
import { GuestFollowing } from './GuestFollowing';
import { GUEST_LAYOUT_HINT_KEY, GUEST_LAYOUT_KEY } from './layout/guestLayout';
import { GUEST_TEST_IDS } from './testIds';

// The guest page in two panes (D1, D10, AC 1, 2): the slide, progress and activity card on the left; subtitles, Listen,
// reactions and the Slide/Questions tabs on the right.
const DUO_OPEN = { width: 890, height: 626 };
const FOLD_SIDEWAYS = { width: 1020, height: 770 };
const FOLD_UPRIGHT = { width: 770, height: 1020 };
const PHONE_SIDEWAYS = { width: 844, height: 390 };

const noListening = () => Promise.resolve();
const view = guestView('live');
const room = {
  round: 'r1',
  questions: 'open' as const,
  names: true,
  reactions: true,
  listRevision: 1,
};
const withTabs: AudienceState = { ...view.state, room };

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type Options = {
  state?: AudienceState;
  guest?: GuestView;
  captions?: boolean;
  pick?: 'two' | 'one';
};

// The whole guest page over the stub hub, with the speaker's live captions coming in.
async function follow(page: Page, mount: Mount, options: Options = {}) {
  const { state = withTabs, guest = view, captions = true, pick } = options;
  if (pick) {
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [GUEST_LAYOUT_KEY, pick],
    );
  }
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...guest, state } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  if (captions) {
    hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
    hub.pushAudienceEvent(captionLine('finalTranslated'));
  }
  return hub;
}

const box = async (target: Locator) => (await target.boundingBox())!;

async function expectInside(inner: Locator, outer: Locator) {
  const a = await box(inner);
  const b = await box(outer);
  expect(a.x).toBeGreaterThanOrEqual(b.x - 0.5);
  expect(a.y).toBeGreaterThanOrEqual(b.y - 0.5);
  expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width + 0.5);
  expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height + 0.5);
}

async function expectNothingScrolls(page: Page) {
  const overflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(overflow.x).toBeLessThanOrEqual(0);
  expect(overflow.y).toBeLessThanOrEqual(0);
}

const left = (page: Page) => page.getByTestId(GUEST_TEST_IDS.paneLeft);
const right = (page: Page) => page.getByTestId(GUEST_TEST_IDS.paneRight);

for (const [name, size] of [
  ['GuestFollowing_WhenDuoOpen_ShouldShowTwoPanes', DUO_OPEN],
  ['GuestFollowing_WhenFoldSideways_ShouldShowTwoPanes', FOLD_SIDEWAYS],
] as const) {
  test(name, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await follow(page, mount);

    const slide = page.getByTestId(GUEST_TEST_IDS.slide);
    await expectInside(slide, left(page));
    await expectInside(page.getByTestId(CAPTIONS.guestStrip), right(page));
    await expectInside(page.getByTestId(LISTEN.listenButton), right(page));
    await expectInside(page.getByTestId(QA_REACTION_ROW_TEST_IDS.row), right(page));
    await expectInside(page.getByTestId(QA_TABS_TEST_IDS.bar), right(page));
    const pane = await box(right(page));
    expect(pane.width).toBeGreaterThanOrEqual(300);
    expect(pane.width).toBeLessThanOrEqual(340);
    expect(Math.round(pane.width)).toBe(GUEST_RIGHT_PANE_WIDTH);
    // Side by side: the left pane ends where the right one begins.
    expect((await box(left(page))).x + (await box(left(page))).width).toBeLessThanOrEqual(pane.x);
    await expectNothingScrolls(page);
  });
}

test('GuestFollowing_WhenPollOpensInTwoPanes_ShouldShowThePollUnderTheSlide', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(FOLD_SIDEWAYS);
  const activity = pollActivity('open');
  const state = { ...withTabs, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity }, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });

  const card = page.getByTestId(POLL_CARD_TEST_IDS.card);
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expectInside(card, left(page));
  const slide = await box(page.getByTestId(GUEST_TEST_IDS.slide));
  expect((await box(card)).y).toBeGreaterThanOrEqual(slide.y + slide.height - 0.5);
  await expectInside(page.getByTestId(QA_TABS_TEST_IDS.bar), right(page));
});

test('GuestFollowing_WhenQuestionsTabInTwoPanes_ShouldKeepTheSlideOnTheLeft', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await follow(page, mount);
  const before = await box(page.getByTestId(GUEST_TEST_IDS.slide));

  await page.getByTestId(QA_TABS_TEST_IDS.questionsTab).click();

  await expect(page.getByTestId(QA_TABS_TEST_IDS.questionsPanel)).toBeVisible();
  await expectInside(page.getByTestId(QA_TABS_TEST_IDS.questionsPanel), right(page));
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  const after = await box(page.getByTestId(GUEST_TEST_IDS.slide));
  expect(after).toEqual(before);
  await expectInside(page.getByTestId(GUEST_TEST_IDS.slide), left(page));
});

test.describe('picked upright', () => {
  test.use({ hasTouch: true });

  test('GuestFollowing_WhenTwoPickedUpright_ShouldStackTheSlideOverThePanes', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(FOLD_UPRIGHT);
    await follow(page, mount, { pick: 'two' });

    const slide = await box(page.getByTestId(GUEST_TEST_IDS.slide));
    const activity = await box(page.getByTestId(GUEST_TEST_IDS.activity));
    const strip = await box(page.getByTestId(CAPTIONS.guestStrip));
    // The slide runs across the top; under it the activity card is on the left and the subtitles on the right.
    expect(slide.width).toBeGreaterThan(FOLD_UPRIGHT.width / 2);
    expect(activity.y).toBeGreaterThanOrEqual(slide.y + slide.height - 0.5);
    expect(strip.y).toBeGreaterThanOrEqual(slide.y + slide.height - 0.5);
    expect(strip.x).toBeGreaterThanOrEqual(activity.x + activity.width - 0.5);
    await expectInside(page.getByTestId(QA_TABS_TEST_IDS.bar), right(page));
    await expectNothingScrolls(page);
  });

  test('GuestFollowing_WhenFullScreenWithTwoPicked_ShouldStillFillTheScreen', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(PHONE_SIDEWAYS);
    await follow(page, mount, { pick: 'two' });

    const slide = await box(page.getByTestId(GUEST_TEST_IDS.slide));
    expect(
      Math.round(
        Math.max(slide.width / PHONE_SIDEWAYS.width, slide.height / PHONE_SIDEWAYS.height) * 100,
      ),
    ).toBe(100);
    await expect(page.getByTestId(GUEST_TEST_IDS.activity)).toBeHidden();
  });
});

test.describe('stored pick', () => {
  test.use({ hasTouch: true });

  test('GuestFollowing_WhenLayoutChanges_ShouldKeepTheSameSlideElement', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(DUO_OPEN);
    await page.addInitScript((k) => localStorage.setItem(k, '1'), GUEST_LAYOUT_HINT_KEY);
    await follow(page, mount);
    await expect(left(page)).not.toHaveCSS('display', 'contents');
    const slide = await page.getByTestId(GUEST_TEST_IDS.slide).elementHandle();
    await slide!.evaluate((el) => el.setAttribute('data-mark', 'same'));

    // The picks go through the layout switch, at the same size: One column, then Two panes again.
    await page.getByTestId(GUEST_TEST_IDS.layoutOne).click();
    await expect(left(page)).toHaveCSS('display', 'contents');
    expect(await page.evaluate((k) => localStorage.getItem(k), GUEST_LAYOUT_KEY)).toBe('one');
    expect(await slide!.evaluate((el) => el.isConnected)).toBe(true);
    await page.getByTestId(GUEST_TEST_IDS.layoutTwo).click();
    await expect(left(page)).not.toHaveCSS('display', 'contents');
    expect(await page.evaluate((k) => localStorage.getItem(k), GUEST_LAYOUT_KEY)).toBe('two');

    const again = await page.getByTestId(GUEST_TEST_IDS.slide).elementHandle();
    expect(await again!.evaluate((el) => el.getAttribute('data-mark'))).toBe('same');
    expect(await slide!.evaluate((el, other) => el === other, again)).toBe(true);
  });
});

test('GuestFollowing_WhenQuestionsTabInTwoPanes_ShouldExposeOnlyTheSelectedTabpanel', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await follow(page, mount);
  const panels = page.getByRole('tabpanel');
  await expect(panels).toHaveCount(1);
  await expect(page.getByTestId(QA_TABS_TEST_IDS.slidePanel)).toHaveAttribute('role', 'tabpanel');

  await page.getByTestId(QA_TABS_TEST_IDS.questionsTab).click();
  await expect(panels).toHaveCount(1);
  await expect(panels).toHaveAttribute('data-testid', QA_TABS_TEST_IDS.questionsPanel);
  await expect(page.getByTestId(QA_TABS_TEST_IDS.slidePanel)).not.toHaveAttribute('role', /.+/);
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
});

test('GuestFollowing_WhenReconnectingInTwoPanes_ShouldDimTheSlideAndSayOffline', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(
    <GuestFollowing
      view={view}
      state={withTabs}
      status="reconnecting"
      setListening={noListening}
    />,
  );

  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toHaveCSS('opacity', '0.6');
  await expect(page.getByTestId(GUEST_TEST_IDS.chip)).toHaveText('Offline');
  await expectInside(page.getByTestId(GUEST_TEST_IDS.slide), left(page));
});

test('GuestFollowing_WhenWaitingForThePresenterInTwoPanes_ShouldShowTheWaitingCardOnTheLeft', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await follow(page, mount, { state: { ...withTabs, current: null } });

  await expectInside(page.getByTestId(GUEST_TEST_IDS.waitingForPresenter), left(page));
  await expectInside(page.getByTestId(QA_TABS_TEST_IDS.bar), right(page));
});

test('GuestFollowing_WhenNoTranslationsAndCaptionsOff_ShouldStillShowTwoPanes', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await follow(page, mount, { guest: translationsOff(view), captions: false });

  await expect(page.getByTestId(GUEST_TEST_IDS.languageChip)).toHaveCount(0);
  await expectInside(page.getByTestId(GUEST_TEST_IDS.slide), left(page));
  await expectInside(page.getByTestId(QA_TABS_TEST_IDS.bar), right(page));
  await expectNothingScrolls(page);
});

test('screenshot: two panes Duo open', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await follow(page, mount);
  await expect(page).toHaveScreenshot('two-panes-duo-open.png');
});

test.describe('screenshot: picked', () => {
  test.use({ hasTouch: true });

  test('screenshot: two panes Fold8 upright picked', async ({ mount, page }) => {
    await page.setViewportSize(FOLD_UPRIGHT);
    await follow(page, mount, { pick: 'two' });
    await expect(page).toHaveScreenshot('two-panes-fold8-upright-picked.png');
  });
});
