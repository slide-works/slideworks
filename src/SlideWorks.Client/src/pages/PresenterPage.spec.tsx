import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { GoButton } from '../test-support/GoButton';
import { HistoryButtons } from '../test-support/HistoryButtons';
import { LocationProbe } from '../test-support/LocationProbe';
import type { PresentationState } from '../presentation/types';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { landedWheel, readyWheel, spinningWith, WHEEL_KEY } from '../test-support/fixtures/wheel';
import { SLIDE_WHEEL_TEST_IDS } from '../slides/wheel/testIds';
import { WHEEL_SLIDE_TEST_IDS } from '../slides/layouts/wheelTestIds';
import { deckPage, me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub, type StubPresentationOptions } from '../test-support/stubDeckHub';
import { settle } from '../test-support/gate';
import { PHONE, SIDEWAYS, SMALL_PHONE } from '../test-support/phone';
import { WHEEL_PANEL_TEST_IDS } from '../wheel/presenter/testIds';

const view = presenterView();
const deckId = view.id;
const route = { hooksConfig: { route: `/decks/${deckId}/present` } };
const presenterPath = `/api/decks/${deckId}/presenter`;
// The timer paused, so nothing on screen ticks.
const paused = (overrides: Partial<PresentationState> = {}) =>
  presentationState({ timer: { state: 'paused', elapsedMs: 760000 }, ...overrides });

// The deck's logo, drawn on every thumbnail.
test.beforeEach(async ({ page }) => {
  await page.route(`**${view.look.logo!.url}`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
});

// Stubs the API and the hub, mounts the presenter window and waits until it can be driven.
async function openPresenter(
  page: Page,
  mount: (component: React.JSX.Element, options: typeof route) => Promise<unknown>,
  presentation: StubPresentationOptions = { state: paused() },
  served = view,
) {
  const hub = await stubDeckHub(page, { presentation });
  await stubApi(page, { '/api/me': { json: me }, [presenterPath]: { json: served } });
  await mount(<AppRoutes />, route);
  return hub;
}

async function waitUntilLive(page: Page) {
  await expect(page.getByTestId('presenter-now')).toBeVisible();
  await expect(page.getByTestId('presenter-page')).toBeFocused();
}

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

// Lets the page run its pending work, so a call it should not make has had its chance.
test('PresenterPage_WhenArrowSpaceAndPageKeysPressed_ShouldMoveThroughUpdatePresentation', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-count')).toHaveText('8 / 16');

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('presenter-count')).toHaveText('9 / 16');
  await page.keyboard.press(' ');
  await expect(page.getByTestId('presenter-count')).toHaveText('10 / 16');
  await page.keyboard.press('PageUp');
  await expect(page.getByTestId('presenter-count')).toHaveText('9 / 16');
  await page.keyboard.press('End');
  await expect(page.getByTestId('presenter-count')).toHaveText('16 / 16');
  await page.keyboard.press('Home');
  await expect(page.getByTestId('presenter-count')).toHaveText('1 / 16');

  expect(hub.updates).toEqual([
    { slide: 9, step: 0, black: false, skipDeepDives: false },
    { slide: 10, step: 0, black: false, skipDeepDives: false },
    { slide: 9, step: 0, black: false, skipDeepDives: false },
    { slide: 16, step: 0, black: false, skipDeepDives: false },
    { slide: 1, step: 0, black: false, skipDeepDives: false },
  ]);
  // The next button names where it goes.
  await expect(page.getByTestId('presenter-next-button')).toHaveAccessibleName(
    'Next: slide 2: Big batches hide the risk',
  );
});

test('PresenterPage_WhenSlideHasReveals_ShouldStepThemAndShowTheNextReveal', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount, { state: paused({ slide: 3, step: 0 }) });
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-next-label')).toHaveText('reveal 1 of 4');

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('presenter-position')).toHaveText('3.1 / 16');
  await expect(page.getByTestId('presenter-next-label')).toHaveText('reveal 2 of 4');
  expect(hub.updates).toEqual([{ slide: 3, step: 1, black: false, skipDeepDives: false }]);
});

test('PresenterPage_WhenNextIsTheWheelsStep_ShouldSayWhatItDoes', async ({ mount, page }) => {
  const served = wheelOnEight({ key: WHEEL_KEY });
  const state = paused({ slide: 8, step: 0, wheel: readyWheel() });
  const hub = await openPresenter(page, mount, { state }, served);
  await waitUntilLive(page);
  const label = page.getByTestId('presenter-next-label');
  const next = page.getByTestId('presenter-next-button');
  await expect(label).toHaveText('spin the wheel');
  await expect(next).toHaveAccessibleName('Next: spin the wheel');

  // Back at step 0 with a pick, Next shows it and doesn't spin.
  hub.pushState({ ...state, seq: 50, wheel: landedWheel() });
  await expect(label).toHaveText('show the result');
  await expect(next).toHaveAccessibleName('Next: show the result');

  // From the slide after, Previous names the wheel's slide alone.
  hub.pushState(paused({ seq: 51, slide: 9, step: 0 }));
  await expect(page.getByTestId('presenter-count')).toHaveText('9 / 16');
  await expect(page.getByTestId('presenter-previous')).toHaveAccessibleName(
    `Previous: slide 8: ${served.slides[7].headline}`,
  );
});

test('PresenterPage_WhenNextIsAStepOfTheWheel_ShouldDrawItWithTheRoomsWheel', async ({
  mount,
  page,
}) => {
  const served = wheelOnEight({ key: WHEEL_KEY });
  // Mateo has been taken off and nothing is picked.
  const state = paused({ slide: 8, step: 0, wheel: { ...readyWheel(), on: 3, off: [2] } });
  const hub = await openPresenter(page, mount, { state }, served);
  await waitUntilLive(page);
  const picture = page.getByTestId('presenter-next');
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

test('PresenterPage_WhenTheSlideHasAWheel_ShouldNotReadItsStepAsAReveal', async ({
  mount,
  page,
}) => {
  const served = wheelOnEight({ key: WHEEL_KEY });
  const state = paused({ slide: 8, step: 0, wheel: readyWheel() });
  const hub = await openPresenter(page, mount, { state }, served);
  await waitUntilLive(page);
  const now = page.getByTestId('presenter-now');
  await expect(now.getByRole('img', { name: 'Wheel, not shown yet' })).toBeVisible();

  hub.pushState({ ...state, seq: 50, step: 1, wheel: landedWheel() });
  await expect(now.getByRole('img', { name: 'Wheel, shown' })).toBeVisible();
  await expect(now.getByRole('img', { name: /^Reveal/ })).toHaveCount(0);
});

test('PresenterPage_WhenALayoutNamedWheelHasNoWheel_ShouldKeepARevealsWords', async ({
  mount,
  page,
}) => {
  const served = wheelOnEight(undefined);
  const hub = await openPresenter(page, mount, { state: paused({ slide: 8, step: 0 }) }, served);
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-next-label')).toHaveText('reveal 1 of 1');
  await expect(page.getByTestId('presenter-next-button')).toHaveAccessibleName(
    'Next: reveal 1 of 1',
  );

  hub.pushState(paused({ seq: 50, slide: 9, step: 0 }));
  await expect(page.getByTestId('presenter-count')).toHaveText('9 / 16');
  await expect(page.getByTestId('presenter-previous')).toHaveAccessibleName(
    `Previous: slide 8: ${served.slides[7].headline}, reveal 1`,
  );
});

test('PresenterPage_WhenSkipDeepDivesOn_ShouldNameTheSkippedSlideInNext', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount, { state: paused({ slide: 9 }) });
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-next-label')).toHaveText('slide 10 · deep dive');
  await expect(page.getByTestId('presenter-next-note')).toHaveText('2 deep dives ahead');

  await page.keyboard.press('d');

  await expect(page.getByTestId('presenter-tool-skip')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('presenter-next-label')).toHaveText('slide 11');
  await expect(page.getByTestId('presenter-next-note')).toHaveText(
    'Skipping deep dive 10: A story map shows the thinnest release',
  );
  expect(hub.updates).toEqual([{ slide: 9, step: 0, black: false, skipDeepDives: true }]);

  // Next steps over the deep dive; the count keeps the deck's numbers.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('presenter-count')).toHaveText('11 / 16');
  await expect(page.getByTestId('presenter-next-note')).toHaveText(
    'Skipping deep dive 12: Lead time fell as the slices got smaller',
  );
});

test('PresenterPage_WhenBlackoutToggled_ShouldShowTheBlackBadgeFromTheState', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-black-badge')).toHaveCount(0);

  await page.keyboard.press('b');
  await expect(page.getByTestId('presenter-black-badge')).toContainText(
    'Audience sees a black screen',
  );
  await expect(page.getByTestId('presenter-tool-black')).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('.');
  await expect(page.getByTestId('presenter-black-badge')).toHaveCount(0);

  await page.getByTestId('presenter-tool-black').click();
  await expect(page.getByTestId('presenter-black-badge')).toBeVisible();
  expect(hub.updates.map((u) => u.black)).toEqual([true, false, true]);
  expect(hub.updates.every((u) => u.slide === 8 && u.step === 0)).toBe(true);
});

test('PresenterPage_WhenNotesToggledAndResized_ShouldHideThemAndKeepTheSize', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount);
  await waitUntilLive(page);
  const notes = page.getByTestId('presenter-notes');
  await expect(notes).toContainText("ask the room for last month's biggest story");

  await page.keyboard.press('n');
  await expect(notes).toHaveCount(0);
  await expect(page.getByTestId('presenter-tool-notes')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('n');
  await expect(notes).toBeVisible();

  const body = page.getByTestId('presenter-notes-body');
  await expect(body).toHaveCSS('font-size', '18px');
  await page.getByRole('button', { name: 'Larger notes' }).click();
  await page.getByRole('button', { name: 'Larger notes' }).click();
  await expect(body).toHaveCSS('font-size', '22px');
  await page.getByRole('button', { name: 'Smaller notes' }).click();
  await expect(body).toHaveCSS('font-size', '20px');
  expect(await page.evaluate(() => localStorage.getItem('slideworks.presenter.notesSize'))).toBe(
    '20',
  );
});

test('PresenterPage_WhenSlideHasNoNotes_ShouldSaySo', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { presentation: { state: paused() } });
  const withoutNotes = presenterView();
  withoutNotes.slides[7].notes = null;
  await stubApi(page, { '/api/me': { json: me }, [presenterPath]: { json: withoutNotes } });
  await mount(<AppRoutes />, route);
  await waitUntilLive(page);

  await expect(page.getByTestId('presenter-notes')).toContainText('No notes for this slide.');
  expect(hub.updates).toEqual([]);
});

test('PresenterPage_WhenOPressed_ShouldOpenOverviewAndEscShouldCloseIt', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);

  await page.keyboard.press('o');
  await expect(page.getByTestId('overview')).toBeVisible();
  await expect(page.getByTestId('presenter-tool-overview')).toHaveAttribute('aria-pressed', 'true');
  // The overview's keys are its own: arrows don't move the talk while it is open.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('overview')).toHaveCount(0);
  await expect(page.getByTestId('presenter-tool-overview')).toBeFocused();
  await settle(page, 300);
  expect(hub.updates).toEqual([]);

  // A slide picked in the overview is a jump: step 0, even for a deep dive.
  await page.keyboard.press('o');
  await page.getByTestId('overview-slide-12').click();
  await expect(page.getByTestId('overview')).toHaveCount(0);
  await expect(page.getByTestId('presenter-count')).toHaveText('12 / 16');
  expect(hub.updates).toEqual([{ slide: 12, step: 0, black: false, skipDeepDives: false }]);
});

test('PresenterPage_WhenACheckboxHasFocus_ShouldStillMoveWithTheArrowsAndLeaveSpaceToIt', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);
  await page.evaluate(() => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = 'probe-checkbox';
    document.querySelector('[data-testid="presenter-page"]')!.appendChild(box);
    box.focus();
  });
  await expect(page.locator('#probe-checkbox')).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('presenter-count')).toHaveText('9 / 16');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('presenter-count')).toHaveText('8 / 16');
  // Space toggles the checkbox and does not move the talk.
  await page.keyboard.press(' ');
  await expect(page.locator('#probe-checkbox')).toBeChecked();
  await settle(page, 300);
  expect(hub.updates).toHaveLength(2);
});

test('PresenterPage_WhenNumberThenEnterTyped_ShouldJumpToThatSlide', async ({ mount, page }) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);

  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('presenter-count')).toHaveText('12 / 16');

  // A number past the end jumps nowhere.
  await page.keyboard.press('4');
  await page.keyboard.press('0');
  await page.keyboard.press('Enter');
  await settle(page, 300);
  expect(hub.updates).toEqual([{ slide: 12, step: 0, black: false, skipDeepDives: false }]);
});

test('PresenterPage_WhenTheSlideChangesOrNoKeyComes_ShouldDropTheTypedNumber', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);
  const typed = page.getByTestId('typed-slide');

  await page.keyboard.press('1');
  await expect(typed).toBeVisible();
  // Another window, a phone or a click moves the talk.
  hub.pushState(paused({ seq: 43, slide: 5 }));
  await expect(page.getByTestId('presenter-count')).toHaveText('5 / 16');
  await expect(typed).toHaveCount(0);

  await page.keyboard.press('2');
  await expect(typed).toBeVisible();
  await page.clock.runFor(3_100);
  await expect(typed).toHaveCount(0);
  await page.keyboard.press('Enter');
  await settle(page, 300);
  expect(hub.updates).toEqual([]);
});

test('PresenterPage_WhenTheKeyListIsOpen_ShouldListTheKeysAndTakeNoOthers', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);

  await page.keyboard.press('1');
  await expect(page.getByTestId('typed-slide')).toHaveText('Go to slide 1 · Enter');

  await page.keyboard.press('?');
  const help = page.getByTestId('keys-help');
  await expect(help).toContainText('Skip deep dives');
  await expect(page.getByTestId('typed-slide')).toHaveCount(0);
  for (const key of ['ArrowRight', 'b', 'd', '4']) await page.keyboard.press(key);
  await settle(page, 300);
  expect(hub.updates).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
});

test('PresenterPage_WhenTPressed_ShouldResetTheTimer', async ({ mount, page }) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);

  await page.keyboard.press('t');
  await expect.poll(() => hub.timers).toEqual(['reset']);
  await expect(page.getByTestId('presenter-timer')).toHaveAttribute('data-state', 'notStarted');
});

test('PresenterPage_WhenConnectionDrops_ShouldShowTheReconnectingBanner', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount, { state: paused(), holdJoin: true });
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-reconnecting')).toHaveCount(0);

  hub.drop();

  await expect(page.getByTestId('presenter-reconnecting')).toHaveText(
    "Reconnecting · the audience window won't follow until it's back",
  );
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();
  await expect(page.getByTestId('presenter-reconnecting')).toHaveCount(0);
});

test('PresenterPage_WhenNoAudienceWindowConnected_ShouldOfferToReopenIt', async ({
  mount,
  page,
}) => {
  const state = paused();
  const hub = await openPresenter(page, mount, {
    state: { ...state, connected: state.connected.filter((c) => c.role !== 'audience') },
  });
  await waitUntilLive(page);
  await page.evaluate(() => {
    const opened: string[][] = [];
    Object.assign(window, { opened });
    window.open = (url?: string | URL, target?: string) => {
      opened.push([String(url), target ?? '']);
      return null;
    };
  });

  // None has been here yet, so it isn't called closed.
  await expect(page.getByTestId('presenter-audience-closed')).toContainText('No audience window ·');
  await expect(page.getByTestId('presenter-audience-reopen')).toHaveText('Open');
  await page.getByTestId('presenter-audience-reopen').click();
  expect(await page.evaluate(() => (window as unknown as { opened: string[][] }).opened)).toEqual([
    [view.audienceUrl, `sw-audience-${deckId}`],
  ]);

  // The audience window joining clears the banner, and closing it says so.
  hub.pushState(paused({ seq: 43 }));
  await expect(page.getByTestId('presenter-audience-closed')).toHaveCount(0);
  hub.pushState(
    paused({ seq: 44, connected: state.connected.filter((c) => c.role !== 'audience') }),
  );
  await expect(page.getByTestId('presenter-audience-closed')).toContainText(
    'Audience window closed ·',
  );
  await expect(page.getByTestId('presenter-audience-reopen')).toHaveText('Reopen');
});

test('PresenterPage_WhenPhoneButtonClicked_ShouldOpenTheDialogWithTheRemoteUrl', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount);
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-tool-phone')).toHaveText('Phone connected');

  await page.getByTestId('presenter-tool-phone').click();
  await expect(page.getByTestId('phone-connect-url')).toHaveText(view.remoteUrl);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('phone-connect')).toHaveCount(0);
  await expect(page.getByTestId('presenter-tool-phone')).toBeFocused();
});

test('PresenterPage_WhenAMoveFails_ShouldShowAMessage', async ({ mount, page }) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);
  hub.fail('UpdatePresentation', 'Not presenting');

  await page.keyboard.press('ArrowRight');

  await expect(page.getByTestId('presenter-error')).toHaveText(
    "Couldn't move the presentation. Check your connection and try again.",
  );
  await expect(page.getByTestId('presenter-count')).toHaveText('8 / 16');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('presenter-error')).toHaveCount(0);
  await expect(page.getByTestId('presenter-count')).toHaveText('9 / 16');
});

test('PresenterPage_WhenTheJoinIsRefused_ShouldShowNotFound', async ({ mount, page }) => {
  const hub = await openPresenter(page, mount, { state: paused(), refuse: true });

  await expect(page.getByTestId('presenter-not-found')).toHaveText('Deck not found');
  await settle(page, 300);
  expect(hub.updates).toEqual([]);
});

test('PresenterPage_WhenTheViewIs404_ShouldShowNotFound', async ({ mount, page }) => {
  await stubDeckHub(page, { presentation: { state: paused() } });
  await stubApi(page, { '/api/me': { json: me }, [presenterPath]: { status: 404 } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('presenter-not-found')).toBeVisible();
});

test('PresenterPage_WhenTheDeckChanges_ShouldReadItAgainAndKeepThePosition', async ({
  mount,
  page,
}) => {
  const hub = await openPresenter(page, mount);
  await waitUntilLive(page);
  const edited = presenterView();
  edited.slides[7].notes = 'Edited by an agent mid-talk.';
  await page.unroute(`**${presenterPath}`);
  await stubApi(page, { [presenterPath]: { json: edited } });

  hub.push({ type: 'DeckChanged', deckId, revision: 2 });

  await expect(page.getByTestId('presenter-notes')).toContainText('Edited by an agent mid-talk.');
  await expect(page.getByTestId('presenter-count')).toHaveText('8 / 16');
});

test('PresenterPage default view screenshot', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPresenter(page, mount);
  await waitUntilLive(page);
  await expect(page.getByTestId('presenter-thumb').first()).toBeVisible();
  await expect(page).toHaveScreenshot();
});

for (const [name, screen] of [
  ['upright', PHONE],
  ['small', SMALL_PHONE],
  ['sideways', SIDEWAYS],
] as const) {
  test.describe(`on a ${name} phone`, () => {
    test.use(screen);

    test('PresenterPage_WhenOpenedOnAPhone_ShouldGoToTheRemoteWithoutJoiningAsAPresenter', async ({
      mount,
      page,
    }) => {
      const hub = await stubDeckHub(page, { presentation: { state: paused() } });
      await stubApi(page, { '/api/me': { json: me }, [presenterPath]: { json: view } });
      await mount(
        <LocationProbe>
          <AppRoutes />
        </LocationProbe>,
        route,
      );

      await expect(page.getByTestId('speaker-page')).toHaveAttribute('data-status', 'live');
      await expect(page.getByTestId('location')).toHaveText(`/remote/${deckId}`);
      await expect(page.getByTestId('presenter-window-note')).toBeVisible();
      expect(hub.presentationJoins.map((join) => join.role)).toEqual(['phone']);
    });
  });
}

test.describe('on a phone', () => {
  test.use(PHONE);

  test('PresenterPage_WhenAskedForAnywayOnAPhone_ShouldOpen', async ({ mount, page }) => {
    const hub = await openPresenter(page, mount);

    await page.getByRole('link', { name: 'Open the presenter window instead' }).click();

    await waitUntilLive(page);
    expect(hub.presentationJoins.map((join) => join.role)).toEqual(['phone', 'presenter']);
    // Turning the phone moves no one.
    await page.setViewportSize({ width: SIDEWAYS.viewport.width, height: 360 });
    await expect(page.getByTestId('presenter-now')).toBeVisible();
  });

  test('Back_AfterBeingSentToTheRemote_ShouldReturnToTheDeck', async ({ mount, page }) => {
    const deckPath = `/decks/${deckId}`;
    await stubDeckHub(page, { presentation: { state: paused() } });
    await stubApi(page, {
      '/api/me': { json: me },
      [`/api/decks/${deckId}`]: { json: { ...deckPage, id: deckId } },
      [presenterPath]: { json: view },
    });
    await mount(
      <LocationProbe>
        <GoButton to={`${deckPath}/present`} />
        <HistoryButtons />
        <AppRoutes />
      </LocationProbe>,
      { hooksConfig: { route: deckPath } },
    );

    await page.getByTestId('go').click();
    await expect(page.getByTestId('location')).toHaveText(`/remote/${deckId}`);
    await page.getByTestId('history-back').click();

    await expect(page.getByTestId('location')).toHaveText(deckPath);
    // And stays: the address that sent the phone on is not in the history to send it again.
    await settle(page, 300);
    await expect(page.getByTestId('location')).toHaveText(deckPath);
  });
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1180 } });

  test('PresenterPage_WhenOpenedOnATabletOrComputer_ShouldOpenAsToday', async ({ mount, page }) => {
    const hub = await openPresenter(page, mount);
    await waitUntilLive(page);
    expect(hub.presentationJoins.map((join) => join.role)).toEqual(['presenter']);
  });

  // The phone is judged once, as the page opens.
  test('PresenterPage_WhenATabletIsMadeNarrow_ShouldStay', async ({ mount, page }) => {
    const hub = await openPresenter(page, mount);
    await waitUntilLive(page);

    await page.setViewportSize({ width: 420, height: 1180 });
    await settle(page, 300);

    await expect(page.getByTestId('presenter-now')).toBeVisible();
    expect(hub.presentationJoins.map((join) => join.role)).toEqual(['presenter']);
  });
});

test.describe('in a small window on a computer', () => {
  test.use({ viewport: { width: 420, height: 400 } });

  test('PresenterPage_WhenOpenedOnATabletOrComputer_ShouldOpenAsToday', async ({ mount, page }) => {
    const hub = await openPresenter(page, mount);
    await waitUntilLive(page);
    expect(hub.presentationJoins.map((join) => join.role)).toEqual(['presenter']);
  });
});

test.describe('on a small tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 600, height: 481 } });

  test('PresenterPage_WhenTheAudienceWindowClosesOnATablet_ShouldMakeReopenBigEnoughToHit', async ({
    mount,
    page,
  }) => {
    const state = paused();
    const without = state.connected.filter((c) => c.role !== 'audience');
    const hub = await openPresenter(page, mount);
    await waitUntilLive(page);

    hub.pushState(paused({ seq: 43, connected: without }));

    const line = page.getByTestId('presenter-audience-closed');
    const reopen = page.getByTestId('presenter-audience-reopen');
    await expect(line).toContainText('Audience window closed ·');
    const box = (await reopen.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect((await line.boundingBox())!.height).toBe(36);
    // Its top and bottom edges are its own, not the neighbours'.
    for (const y of [box.y + 1, box.y + box.height - 1]) {
      const hit = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-testid'),
        [box.x + box.width / 2, y],
      );
      expect(hit).toBe('presenter-audience-reopen');
    }
  });
});

test('PresenterPage_WhenTheDeckHasAWheel_ShouldListWAndShowNoPanelElsewhere', async ({
  mount,
  page,
}) => {
  const wheeled = presenterView();
  wheeled.slides[1] = {
    ...wheeled.slides[1],
    layout: 'wheel',
    slots: { headline: 'Who goes first?', entries: ['Noor', 'Ben'] },
  } as (typeof wheeled.slides)[number];
  const hub = await openPresenter(page, mount, { state: paused() }, wheeled);
  await waitUntilLive(page);

  await expect(page.getByTestId(WHEEL_PANEL_TEST_IDS.panel)).toHaveCount(0);
  await page.keyboard.press('w');
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').filter({ hasText: 'wheel' })).toHaveText(
    'WSpin the wheel',
  );
  expect(hub.wheels).toEqual([]);
});

test('PresenterPage_WhenTheDeckHasNoWheel_ShouldNotListW', async ({ mount, page }) => {
  await openPresenter(page, mount);
  await waitUntilLive(page);

  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await expect(page.getByTestId('keys-help-row').filter({ hasText: 'wheel' })).toHaveCount(0);
});
