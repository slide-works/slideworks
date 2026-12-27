import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import type { LiveView } from '../../live/liveView';
import { captionsState } from '../../test-support/fixtures/captions';
import { presenterView } from '../../test-support/fixtures/presenting';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { expectTouchSize, fontsLoaded } from '../../test-support/phone';
import { PHONE_SIZES, TABLET_SIZES } from '../../test-support/tabletSizes';
import { supportedLanguages } from '../../translations/languages';

// The tablet presenter window's one-row top bar and its More panel (SW-2019 T4).

const deck = presenterView();
const deckId = deck.id;

// With the smallest screen the rule calls a tablet.
const SIZES = { ...TABLET_SIZES, smallest: { width: 600, height: 481 } };
type SizeName = keyof typeof SIZES;
const names = Object.keys(SIZES) as SizeName[];
const GROUPS = {
  upright: names.filter((name) => SIZES[name].width <= SIZES[name].height),
  sideways: names.filter((name) => SIZES[name].width > SIZES[name].height),
};

test.use({ hasTouch: true });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

type Options = {
  size?: { width: number; height: number };
  live?: boolean;
  // What PUT look and DELETE live answer.
  lookStatus?: number;
  endStatus?: number;
  // The first read of the live session fails.
  readFails?: boolean;
};

async function open(
  mount: Mount,
  page: Page,
  { size = TABLET_SIZES.ipad11Upright, live = true, ...options }: Options = {},
) {
  await page.setViewportSize(size);
  // 256 slides, so that the count is as wide as it gets.
  const view = {
    ...deck,
    slides: Array.from({ length: 256 }, (_, i) => ({
      ...deck.slides[i % deck.slides.length]!,
      number: i + 1,
    })),
  };
  const window = await openPresenterWindow(page, { view, longNotes: true, live });
  const liveView: LiveView = {
    sessionId: live ? 'session-1' : null,
    code: view.join.code,
    codeLabel: view.join.codeLabel,
    joinUrl: view.join.joinUrl,
    hostLabel: view.join.hostLabel,
    live,
    joinedCount: live ? 8888 : 0,
    joinBar: false,
    captions: false,
    screenCaptions: { language: null, languages: ['en', 'th'] },
    readingIn: live
      ? supportedLanguages.map(({ code }) => ({ code, count: 8888, listeners: 88 }))
      : null,
  };
  const ends: string[] = [];
  await page.route(`**/api/decks/${deckId}/live`, (route) => {
    if (route.request().method() === 'DELETE') {
      ends.push('DELETE');
      const status = options.endStatus ?? 204;
      return route.fulfill({ status, json: status === 204 ? undefined : {} });
    }
    return options.readFails
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({ json: liveView });
  });
  await page.route(`**/api/decks/${deckId}/look`, (route) =>
    route.fulfill({ status: options.lookStatus ?? 200, json: {} }),
  );
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('presenter-more')).toBeVisible();
  if (live && !options.readFails) {
    await expect(page.getByTestId('live-chip-count')).toHaveText('8888 joined');
    await expect.poll(() => window.hub.watches).toContain(deckId);
  }
  await fontsLoaded(page);
  return { ...window, ends, liveView };
}

// The media queries answer, and the window draws itself again, a frame after the size changes.
async function resize(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );
}

const rect = async (locator: Locator) => (await locator.boundingBox())!;
const box = (page: Page, testId: string) => rect(page.getByTestId(testId));
const doubleText = (page: Page) =>
  page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
const panelOf = (page: Page) => page.getByRole('dialog', { name: 'More controls' });
const more = (page: Page) => page.getByTestId('presenter-more');

// The longest of everything at once: slide 128.12 of 256, ten hours over a talk of a minute, the timer paused, and
// the subtitles paused.
async function longest(page: Page, { hub, state }: Awaited<ReturnType<typeof open>>) {
  hub.pushState({
    ...state,
    seq: undefined,
    slide: 128,
    step: 12,
    talkMinutes: 1,
    timer: { state: 'paused', elapsedMs: 39_600_000 },
  });
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'paused', pausedBy: null }));
  await expect(page.getByTestId('presenter-position')).toHaveText('128.12 / 256');
  await expect(page.getByTestId('presenter-time-left')).toHaveText('10:59:00 over');
  await expect(page.getByTestId('captions-cc-chip-short')).toHaveText('Paused');
}

// The bar's parts from left to right: each on the screen and in the bar, after the one before it, all on one line.
async function expectOneRow(page: Page, parts: Locator[], what: string) {
  const bar = await box(page, 'presenter-top-bar');
  let right = 0;
  for (const [i, part] of parts.entries()) {
    const it = await rect(part);
    const which = `${what} part ${i}`;
    expect(it.x, which).toBeGreaterThanOrEqual(right - 0.5);
    expect(it.y, which).toBeGreaterThanOrEqual(bar.y - 0.5);
    expect(it.y + it.height, which).toBeLessThanOrEqual(bar.y + bar.height + 0.5);
    expect(Math.abs(it.y + it.height / 2 - (bar.y + bar.height / 2)), which).toBeLessThan(3);
    right = it.x + it.width;
  }
  expect(right, what).toBeLessThanOrEqual(page.viewportSize()!.width);
}

// The box that holds the subtitles chip and the live status.
const statusBox = (page: Page) => page.getByTestId('presenter-live-chip').locator('..');

for (const [way, group] of Object.entries(GROUPS)) {
  test(`TopBar_WhenLiveAtEachTabletSize_ShouldStayOnOneRow (${way})`, async ({ mount, page }) => {
    const window = await open(mount, page);
    await longest(page, window);
    const parts = [
      page.getByTestId('presenter-position'),
      page.getByTestId('presenter-timer').locator('..'),
      page.getByTestId('presenter-timer-pause'),
      page.getByTestId(CAPTIONS_TEST_IDS.ccChip),
      page.getByRole('group', { name: /^Live, code/ }),
      more(page),
    ];

    for (const name of group) {
      await resize(page, SIZES[name]);
      expect((await box(page, 'presenter-top-bar')).height, name).toBeLessThanOrEqual(56);
      await expectOneRow(page, parts, name);
      // With text at its usual size all of it is in view, with nothing to scroll to.
      expect(
        await statusBox(page).evaluate((el) => el.scrollWidth - el.clientWidth),
        name,
      ).toBeLessThanOrEqual(0);
    }
  });
}

test('TopBar_WhenTextIsTwiceTheSize_ShouldStayOnOneRowWithEverythingInReach', async ({
  mount,
  page,
}) => {
  const window = await open(mount, page);
  await longest(page, window);
  await doubleText(page);
  const status = statusBox(page);
  const live = page.getByTestId('presenter-live-chip');
  const position = page.getByTestId('presenter-position');
  const parts = [
    page.getByTestId('presenter-timer').locator('..'),
    page.getByTestId('presenter-timer-pause'),
    status,
    more(page),
  ];

  for (const name of ['smallest', 'duoUpright', 'ipad11Upright', 'ipad13Sideways'] as const) {
    await resize(page, SIZES[name]);
    const short = SIZES[name].width < 640;
    await expectOneRow(page, short ? parts : [position, ...parts], name);
    // The subtitles chip is whole, with nothing to scroll to; the live status scrolls beside it.
    expect(await status.evaluate((el) => el.scrollWidth - el.clientWidth), name).toBe(0);
    const room = await rect(status);
    const chip = await box(page, CAPTIONS_TEST_IDS.ccChip);
    expect(chip.x, name).toBeGreaterThanOrEqual(room.x - 0.5);
    expect(chip.x + chip.width, name).toBeLessThanOrEqual(room.x + room.width + 0.5);
    const code = await rect(live);
    expect(code.width, name).toBeGreaterThanOrEqual(44);
    await live.evaluate((el) => el.scrollTo(el.scrollWidth, 0));
    const count = await box(page, 'live-chip-count');
    expect(count.x + count.width, name).toBeLessThanOrEqual(code.x + code.width);
  }

  // The slide's number leaves the shortest bar only while the chip has something to say.
  await resize(page, SIZES.smallest);
  expect((await rect(position)).width).toBeLessThanOrEqual(1);
  // Offline is the longest of the chip's short forms.
  window.hub.pushAudienceEvent(captionsState('reconnecting', { state: 'reconnecting' }));
  await expect(page.getByTestId('captions-cc-chip-short')).toHaveText('Offline');
  const offline = await box(page, CAPTIONS_TEST_IDS.ccChip);
  const room = await rect(status);
  expect(offline.x).toBeGreaterThanOrEqual(room.x - 0.5);
  expect(offline.x + offline.width).toBeLessThanOrEqual(room.x + room.width + 0.5);
  window.hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  await expect.poll(async () => (await rect(position)).width).toBeGreaterThan(40);

  // The number of slides gives way to the rest, and is still read out.
  await expect(page.getByTestId('presenter-position')).toHaveText('128.12 / 256');
  expect((await rect(page.getByText('/ 256', { exact: true }))).width).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(600);
});

test('TopBar_WhenOnATablet_ShouldHaveItsOwnControlsAtLeast44Px', async ({ mount, page }) => {
  await open(mount, page, { size: SIZES.smallest });
  await expectTouchSize(page.getByTestId('presenter-timer-pause'));
  await expectTouchSize(more(page));

  await more(page).tap();
  for (const id of [
    'presenter-more-close',
    'presenter-timer-reset',
    'talk-length',
    'live-chip-join-bar',
    CAPTIONS_TEST_IDS.liveChipToggle,
    'live-chip-end',
    'presenter-tool-notes',
    'presenter-tool-phone',
    'presenter-more-audience',
  ])
    await expectTouchSize(page.getByTestId(id));
});

const LEFT_OUT = [
  'presenter-clock',
  'presenter-timer-reset',
  'talk-length',
  'reading-in',
  'live-chip-join-bar',
  CAPTIONS_TEST_IDS.liveChipToggle,
  'live-chip-end',
  'presenter-tool-notes',
  'presenter-tool-phone',
  'presenter-more-audience',
  'presenter-no-audience',
  'presenter-chip',
];

// Every control is in the panel, and scrolling the panel brings each into it, below what stays at its top.
async function expectAllInReach(page: Page, what: string) {
  const panel = panelOf(page);
  const { width, height } = page.viewportSize()!;
  const sheet = await rect(panel);
  expect(sheet.x, what).toBeGreaterThanOrEqual(0);
  expect(sheet.y, what).toBeGreaterThanOrEqual(0);
  expect(sheet.x + sheet.width, what).toBeLessThanOrEqual(width);
  expect(sheet.y + sheet.height, what).toBeLessThanOrEqual(height);
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth), what).toBeLessThanOrEqual(
    0,
  );
  const head = await rect(page.getByTestId('presenter-more-close').locator('../..'));
  const top = head.y + head.height;
  const room = sheet.y + sheet.height - top;
  for (const id of LEFT_OUT) {
    const part = panel.getByTestId(id);
    await expect(part, `${what} ${id}`).toHaveCount(1);
    await part.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    const it = await rect(part);
    // A list of languages can be taller than the room at large text: its end is checked, and it scrolls.
    if (it.height <= room) expect(it.y, `${what} ${id}`).toBeGreaterThanOrEqual(top - 0.5);
    expect(it.y + it.height, `${what} ${id}`).toBeLessThanOrEqual(sheet.y + sheet.height + 0.5);
  }
  expect(room, what).toBeGreaterThan(100);
  await expect(page.getByTestId('presenter-more-close'), what).toBeInViewport({ ratio: 1 });
}

test('MorePanel_WhenOpened_ShouldOfferEveryControlLeftOutOfTheBar', async ({ mount, page }) => {
  await open(mount, page);
  await more(page).tap();
  const panel = panelOf(page);
  await expect(panel.getByTestId('presenter-more-audience')).toHaveAccessibleDescription(
    'Opens in a new tab. Switch tabs to come back to your notes.',
  );
  await expect(panel).toContainText('Time of day');

  for (const [name, size] of Object.entries(SIZES)) {
    await resize(page, size);
    await expectAllInReach(page, name);
  }
  await doubleText(page);
  await resize(page, SIZES.smallest);
  await expectAllInReach(page, 'smallest at 200%');
});

test('MorePanel_WhenOpened_ShouldSayThatAMirroringProjectorShowsTheNotes', async ({
  mount,
  page,
}) => {
  await open(mount, page, { size: SIZES.smallest });
  await more(page).tap();
  const warning = panelOf(page).getByText(
    'A projector that mirrors this screen shows your notes too.',
  );
  await warning.scrollIntoViewIfNeeded();
  await expect(warning).toBeInViewport({ ratio: 1 });
});

test('MorePanel_WhenTextIsTwiceTheSize_ShouldSitUnderTheBar', async ({ mount, page }) => {
  await open(mount, page);
  await doubleText(page);
  for (const [name, size] of Object.entries(SIZES)) {
    await resize(page, size);
    await more(page).tap();
    const bar = await box(page, 'presenter-top-bar');
    const sheet = await rect(panelOf(page));
    expect(sheet.y, name).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(sheet.y + sheet.height, name).toBeLessThanOrEqual(size.height);
    await page.getByTestId('presenter-more-close').tap();
  }
});

test('MorePanel_WhenTheBackdropOverNextIsTapped_ShouldCloseAndNotMoveTheTalk', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page);
  for (const [name, size] of Object.entries(SIZES)) {
    await resize(page, size);
    await more(page).tap();
    const sheet = await rect(panelOf(page));
    const next = await box(page, 'presenter-next-button');
    const at = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
    expect(sheet.y + sheet.height, name).toBeLessThanOrEqual(next.y);
    await page.touchscreen.tap(at.x, at.y);
    await expect(panelOf(page), name).toHaveCount(0);
  }
  expect(hub.updates).toHaveLength(0);
});

test('MorePanel_WhenClosed_ShouldGiveFocusBackToMore', async ({ mount, page }) => {
  await open(mount, page);
  const ways = {
    button: () => page.getByTestId('presenter-more-close').tap(),
    escape: () => page.keyboard.press('Escape'),
    backdrop: () => page.touchscreen.tap(20, 500),
  };
  for (const [way, close] of Object.entries(ways)) {
    await more(page).tap();
    await expect(panelOf(page), way).toBeVisible();
    await close();
    await expect(panelOf(page), way).toHaveCount(0);
    await expect(more(page), way).toBeFocused();
  }
});

// Taps End twice where little of it is in view, at the panel's foot, as a thumb does: a locator's tap would scroll
// first. Then says what is under the finger.
async function doubleTapEndAtTheFoot(page: Page) {
  const end = page.getByTestId('live-chip-end');
  await end.evaluate((el) => {
    const panel = el.closest('dialog')!;
    const below = el.getBoundingClientRect().top - panel.getBoundingClientRect().bottom;
    panel.scrollTop += below + 16;
  });
  const it = await rect(end);
  const sheet = await rect(panelOf(page));
  const at = {
    x: it.x + it.width / 2,
    y: (it.y + Math.min(it.y + it.height, sheet.y + sheet.height)) / 2,
  };
  await page.touchscreen.tap(at.x, at.y);
  await page.touchscreen.tap(at.x, at.y);
  return page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.dataset.testid,
    at,
  );
}

test('EndButton_WhenDoubleTappedAtEachTabletSize_ShouldOnlyAsk', async ({ mount, page }) => {
  const { ends, hub } = await open(mount, page);
  const under: (string | undefined)[] = [];

  for (const [name, size] of Object.entries(SIZES)) {
    await resize(page, size);
    await more(page).tap();
    under.push(await doubleTapEndAtTheFoot(page));

    await expect(page.getByTestId('live-chip-end-question'), name).toBeVisible();
    await expect(page.getByTestId('live-chip-end-keep'), name).toBeFocused();
    await expect(page.getByRole('dialog'), name).toHaveCount(1);
    await page.getByTestId('presenter-more-close').tap();
  }

  // The second tap had something else under it at some size, or this proved nothing.
  expect(under).toContain('presenter-more-audience');
  expect(ends).toEqual([]);
  expect(hub.updates).toHaveLength(0);
});

test('EndQuestion_WhenAnotherRowIsTappedRightAfter_ShouldTakeTheTap', async ({ mount, page }) => {
  await open(mount, page);
  await more(page).tap();
  await page.getByTestId('live-chip-end').tap();

  // Elsewhere in the panel, so no part of a double tap, however soon.
  await page.getByTestId('presenter-tool-notes').tap();

  await expect(page.getByTestId('presenter-tool-notes')).toHaveAttribute('aria-pressed', 'false');
});

// Call before More is opened. heard() then lists what the live status said from here on.
async function listen(page: Page) {
  // Notes whether a modal dialog had the page inert as the words were written: nobody hears them then.
  await page.getByTestId('live-chip-announcement').evaluate((region) => {
    const heard: string[] = [];
    Object.assign(globalThis, { heard });
    new MutationObserver(() =>
      heard.push(
        `${region.textContent}${document.querySelector('dialog:modal') ? ' (inert)' : ''}`,
      ),
    ).observe(region, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (globalThis as unknown as { heard: string[] }).heard);
}

// The session is ended on another device: the next read of it, after a reconnect, finds it over.
function endElsewhere({ hub, liveView }: Awaited<ReturnType<typeof open>>) {
  liveView.live = false;
  hub.drop();
}

test('MorePanel_WhenNothingHadTheFocusAsItOpened_ShouldGiveFocusToMore', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  // As on an iPad, where a tap doesn't focus a button: nothing has the focus by the time the tap's click is handled.
  await page.evaluate(() =>
    window.addEventListener('click', () => (document.activeElement as HTMLElement).blur(), true),
  );
  await more(page).tap();
  await expect(panelOf(page)).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(panelOf(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
});

test('MorePanel_WhenEndedElsewhereWithTheQuestionOpen_ShouldCloseAndSayItOutsideThePanel', async ({
  mount,
  page,
}) => {
  const window = await open(mount, page);
  const heard = await listen(page);
  await more(page).tap();
  await page.getByTestId('live-chip-end').tap();
  await expect(page.getByTestId('live-chip-end-question')).toBeVisible();

  endElsewhere(window);

  await expect(panelOf(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  await expect.poll(heard).toEqual(['Live session ended']);
  expect(window.ends).toEqual([]);
});

test('MorePanel_WhenEndedElsewhereWithNothingAsked_ShouldStayOpen', async ({ mount, page }) => {
  const window = await open(mount, page);
  await more(page).tap();

  endElsewhere(window);

  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
  await expect(page.getByTestId('live-chip-end')).toHaveCount(0);
  await expect(panelOf(page)).toBeVisible();
});

test('MorePanel_WhenEndingSucceeds_ShouldCloseAndSayItOutsideThePanel', async ({ mount, page }) => {
  const { ends } = await open(mount, page);
  const heard = await listen(page);
  await more(page).tap();
  await page.getByTestId('live-chip-end').tap();

  await page.getByTestId('live-chip-end-confirm').tap();

  await expect(panelOf(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
  await expect.poll(heard).toEqual(['Live session ended']);
  expect(ends).toEqual(['DELETE']);
});

test('MorePanel_WhenFoldedToAPhoneAndUnfolded_ShouldStayClosed', async ({ mount, page }) => {
  await open(mount, page);
  await more(page).tap();

  await resize(page, PHONE_SIZES.flip);
  await expect(more(page)).toHaveCount(0);
  await resize(page, TABLET_SIZES.ipad11Upright);

  await expect(more(page)).toBeVisible();
  await expect(page.getByTestId('presenter-more-panel')).toHaveCount(0);
});

test('TopBar_WhenSubtitlesPauseWithMoreClosed_ShouldSayItInTheBar', async ({ mount, page }) => {
  const { hub } = await open(mount, page, { size: SIZES.smallest });
  const chip = page.getByTestId('presenter-top-bar').getByTestId(CAPTIONS_TEST_IDS.ccChip);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  // All is well: out of sight in a narrow bar, and there to announce a change.
  await expect(chip).toHaveAttribute('role', 'status');
  const node = (await chip.elementHandle())!;

  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'paused', pausedBy: null }));

  await expect(chip).toHaveAccessibleName('Subtitles paused');
  expect((await rect(chip)).width).toBeGreaterThan(40);
  expect(await node.evaluate((el) => el.isConnected)).toBe(true);
});

test('TopBar_WhenCaptionsAreChangedThenFolded_ShouldShowTheNewValue', async ({ mount, page }) => {
  await open(mount, page);
  const toggle = page.getByTestId(CAPTIONS_TEST_IDS.liveChipToggle);
  await more(page).tap();
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await resize(page, PHONE_SIZES.flip);

  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('TopBar_WhenALiveCallFails_ShouldSaySoOnceWhereThePresenterLooks', async ({ mount, page }) => {
  await open(mount, page, { size: SIZES.smallest, lookStatus: 500 });
  const error = page.getByTestId('live-chip-error');
  await more(page).tap();

  await page.getByTestId('live-chip-join-bar').tap();

  // In the panel, and in view however far the panel is scrolled.
  await expect(error).toHaveText('Could not change the join bar.');
  await expect(panelOf(page).getByTestId('live-chip-error')).toHaveCount(1);
  await page.getByTestId('presenter-chip').scrollIntoViewIfNeeded();
  await expect(error).toBeInViewport({ ratio: 1 });

  await page.getByTestId('presenter-more-close').tap();
  await expect(error).toHaveCount(1);
  await expect(error).toBeInViewport({ ratio: 1 });
  const bar = await box(page, 'presenter-top-bar');
  expect((await rect(error)).y).toBeGreaterThanOrEqual(bar.y + bar.height);
});

test('TopBar_WhenTheLiveSessionCannotBeRead_ShouldOfferRetryInTheBar', async ({ mount, page }) => {
  await open(mount, page, { size: SIZES.smallest, readFails: true });
  const retry = page.getByTestId('presenter-top-bar').getByTestId('live-chip-retry');

  await expect(retry).toBeInViewport({ ratio: 1 });
  await expectTouchSize(retry);
  await expect(page.getByTestId('live-chip-error')).toHaveText('Could not read the live session.');
  await expect(page.getByTestId('live-chip-error')).toHaveCount(1);
});
