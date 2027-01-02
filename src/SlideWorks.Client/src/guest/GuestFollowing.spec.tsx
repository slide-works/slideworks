import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { createI18n } from '@slideworks/core/i18n/i18n';
import { AppRoutes } from '../AppRoutes';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { pollActivity } from '../test-support/fixtures/pollStates';
import { quickPollActivity } from '../test-support/fixtures/quickPollStates';
import { questionActivity, questionGuestView } from '../test-support/fixtures/questionStates';
import { decodeQr } from '../test-support/decodeQr';
import { stubOpenResponses } from '../openResponses/stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as OPEN } from '../openResponses/testIds';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { stubPollApi } from '../test-support/stubPollApi';
import { captionsState } from '../test-support/fixtures/captions';
import { appPosts, installAppBridge } from '../test-support/listen/appBridge';
import { GuestFollowingHarness } from '../test-support/listen/GuestFollowingHarness';
import { GuestFollowing } from './GuestFollowing';
import { GuestScreens } from './GuestScreens';
import { QA_SLIDE_TEST_IDS as QA } from '../qa/testIds';
import { QUICK_CARD_TEST_IDS as QUICK } from '../quickPolls/guest/testIds';
import { QUESTION_CARD_TEST_IDS as CARD } from '../questions/guest/testIds';
import { GUEST_TEST_IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 } });

const LIVE_CAPTIONS = captionsState('pausedLeftApp', { state: 'live', pausedBy: null });
const noListening = () => Promise.resolve();

const view = guestView('live');
type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

test('mirrors state.current at the phone width with the waiting card and no sideways scroll', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);

  await expect(slide).toHaveAttribute('data-slide', '3');
  await expect(slide.getByTestId('slide-3')).toHaveCount(1);
  await expect(page.getByTestId(GUEST_TEST_IDS.progress)).toHaveText('3 / 12');
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toHaveText(
    'Nothing to answer yet',
  );
  const box = await slide.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(360);
  expect(Math.round((box!.width / box!.height) * 100)).toBe(178);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('GuestFollowing_WhenSlideIsChinese_ShouldPutThatScriptsNotoFaceFirst', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const stackOf = async (code: string) => {
    const state = { ...view.state, language: { code, fallbackLines: 0 } };
    await mount(
      <GuestFollowing view={view} state={state} status="live" setListening={noListening} />,
    );
    const slide = page.getByTestId(GUEST_TEST_IDS.slide).getByTestId('slide-3');
    return slide.evaluate((el) => ({
      lang: el.closest('[lang]')?.getAttribute('lang'),
      stack: getComputedStyle(el).getPropertyValue('--sw-noto-stack').replaceAll('"', "'"),
    }));
  };
  const hans = await stackOf('zh-Hans');
  expect(hans.lang).toBe('zh-Hans');
  expect(hans.stack).toMatch(/^'Noto Sans Thai', 'Noto Sans SC', 'Noto Sans JP'/);
});

test('GuestFollowing_WhenSlideIsTraditionalChinese_ShouldPutNotoSansTcFirst', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = { ...view.state, language: { code: 'zh-Hant', fallbackLines: 0 } };
  await mount(
    <GuestFollowing view={view} state={state} status="live" setListening={noListening} />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide).getByTestId('slide-3');
  const stack = await slide.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--sw-noto-stack').replaceAll('"', "'"),
  );
  expect(stack).toMatch(/^'Noto Sans Thai', 'Noto Sans TC', 'Noto Sans JP'/);
});

test('GuestFollowing_WhenSlideIsCantonese_ShouldPutNotoSansTcFirst', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = { ...view.state, language: { code: 'yue', fallbackLines: 0 } };
  await mount(
    <GuestFollowing view={view} state={state} status="live" setListening={noListening} />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide).getByTestId('slide-3');
  const stack = await slide.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--sw-noto-stack').replaceAll('"', "'"),
  );
  expect(stack).toMatch(/^'Noto Sans Thai', 'Noto Sans TC', 'Noto Sans JP'/);
});

for (const [code, noto] of [
  ['zh-Hans', 'SC'],
  ['zh-Hant', 'TC'],
] as const) {
  test(`GuestFollowing_When${code === 'zh-Hans' ? 'Simplified' : 'Traditional'}ChineseOnATemplateWithItsOwnFont_ShouldKeepTheTemplateFontOnTheLayout`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const look = structuredClone(view.look);
    look.template.type.head = 'Playfair Display';
    look.template.type.body = 'Lora';
    const state = { ...view.state, language: { code, fallbackLines: 0 } };
    await mount(
      <GuestFollowing
        view={{ ...view, look }}
        state={state}
        status="live"
        setListening={noListening}
      />,
    );
    const heading = page.getByTestId(GUEST_TEST_IDS.slide).getByTestId('bullets-headline');
    const family = (await heading.evaluate((el) => getComputedStyle(el).fontFamily)).replaceAll(
      '"',
      "'",
    );
    expect(family).toMatch(
      new RegExp(
        `^'Playfair Display', '?Lora'?, 'Noto Sans Thai', 'Noto Sans ${noto}', 'Noto Sans JP'`,
      ),
    );
  });
}

test('a black state shows a black screen with no slide in it', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = { ...view.state, current: { ...view.state.current!, black: true } };
  await mount(
    <GuestFollowing view={view} state={state} status="live" setListening={noListening} />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);

  await expect(slide).toHaveAttribute('data-black', 'true');
  await expect(slide).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(slide.getByTestId('slide-3')).toHaveCount(0);
});

test('landscape fills the screen with the slide and hides the card', async ({ mount, page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);

  await expect(page.getByTestId(GUEST_TEST_IDS.activity)).toBeHidden();
  const box = await slide.boundingBox();
  expect(Math.round(box!.height)).toBe(390);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the page follows the presenter: a pushed state moves the slide', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  await expect(slide).toHaveAttribute('data-slide', '3', { timeout: 15_000 });

  hub.pushAudienceEvent(
    audienceState({
      seq: 43,
      current: {
        ...view.state.current!,
        index: 4,
        layout: 'divider',
        slots: { title: 'Next part' },
      } as never,
    }),
  );

  await expect(slide).toHaveAttribute('data-slide', '4');
  await expect(page.getByTestId(GUEST_TEST_IDS.progress)).toHaveText('4 / 12');
});

test('the page shows the ended screen on audienceEnded', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();

  hub.pushAudienceEvent({ type: 'audienceEnded' });

  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
});

test('a reconnecting status dims the slide and turns the chip amber', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(
    <GuestFollowing
      view={view}
      state={view.state}
      status="reconnecting"
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toHaveCSS('opacity', '0.6');
  await expect(page.getByTestId(GUEST_TEST_IDS.chip)).toHaveText('Offline');
});

test('a live status shows the green Live chip and a full slide', async ({ mount, page }) => {
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toHaveCSS('opacity', '1');
  await expect(page.getByTestId(GUEST_TEST_IDS.chip)).toHaveText('Live');
  await expect(page.getByText('Slide 3 of 12')).toHaveCount(1);
});

test('the phone mirrors the configured join address and QR code', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const current = {
    ...view.state.current!,
    layout: 'join',
    slots: {},
    steps: 0,
    step: 0,
  } as never;
  const state = { ...view.state, current };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  void hub;
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  await expect(slide.getByTestId('join-code')).toHaveText('482 913');
  await expect(slide.getByTestId('join-host')).toHaveText('slideworks.live');
  expect(await decodeQr(page, slide.getByTestId('join-qr'))).toBe('https://slideworks.live/482913');
  await expect(slide.getByTestId('join-not-live')).toHaveCount(0);
  await expect(slide.getByTestId('join-count')).toHaveCount(0);
});

test('while following, nothing scrolls at 390x844 or 844x390', async ({ mount, page }) => {
  await page.clock.install();
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  void hub;
  await stubApi(page, { '/api/join/482913': { json: view } });
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
  await page.clock.runFor(2100);
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  const scrolls = () =>
    page.evaluate(() => {
      const el = document.documentElement;
      return [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth];
    });
  expect(await scrolls()).toEqual([0, 0]);
  await expect(page.getByTestId(GUEST_TEST_IDS.privacyOpen)).toBeVisible();

  await page.setViewportSize({ width: 844, height: 390 });
  expect(await scrolls()).toEqual([0, 0]);
  await expect(page.getByTestId(GUEST_TEST_IDS.privacyOpen)).toBeHidden();
  const box = await page.getByTestId(GUEST_TEST_IDS.slide).boundingBox();
  expect(Math.round(box!.height)).toBe(390);
});

test('the following screen shows the night surface with no flat colour of its own', async ({
  mount,
  page,
}) => {
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
});

// The screens a guest sees, through the shell that paints the night surface, in a live state on the current slide. The
// look has no logo: guest images need a real image behind them, and the baseline must not show a broken one.
async function mountFollowingScreen(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Parameters<Parameters<typeof test>[2]>[0]['page'],
) {
  await page.clock.install();
  const withoutLogo = { ...view, look: { ...view.look, logo: null } };
  await mount(
    <GuestScreens
      view={withoutLogo}
      state={withoutLogo.state}
      status="live"
      onRetry={() => {}}
      setListening={noListening}
    />,
  );
  await page.clock.runFor(2100);
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.slide).getByTestId('slide-3')).toHaveCount(1);
}

test('GuestFollowing screenshot at 390 wide', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mountFollowingScreen(mount, page);
  await expect(page).toHaveScreenshot('guest-following-390.png');
});

test('GuestFollowing screenshot in landscape', async ({ mount, page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await mountFollowingScreen(mount, page);
  await expect(page).toHaveScreenshot('guest-following-landscape.png');
});

test('live with no current shows the waiting placeholder, then the slide when a state arrives', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const empty = { ...view.state, current: null };
  const hub = await stubDeckHub(page, { audience: { state: empty } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state: empty } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  const placeholder = page.getByTestId(GUEST_TEST_IDS.waitingForPresenter);
  await expect(placeholder).toHaveText('Waiting for the presenter');
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toHaveCount(0);
  await expect(page.getByTestId(GUEST_TEST_IDS.progress)).toHaveCount(0);
  await expect(page.getByTestId(GUEST_TEST_IDS.activity)).toBeVisible();
  const box = await placeholder.boundingBox();
  expect(Math.round((box!.width / box!.height) * 100)).toBe(178);

  hub.pushAudienceEvent(audienceState({ seq: 99 }));

  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toHaveAttribute('data-slide', '3');
  await expect(placeholder).toHaveCount(0);
});

// A guest's phone draws no question list: its Q&A slide is the title over a blank body while the room can ask, and says
// "Questions are off" only when the room has no round.
const qaState = (room: typeof view.state.room) => ({
  ...view.state,
  room,
  current: { ...view.state.current!, layout: 'qa', slots: {}, steps: 0, step: 0 } as never,
});
const openRoom = {
  round: 'r1',
  questions: 'open' as const,
  names: true,
  reactions: true,
  listRevision: 1,
};

test('a live qa slide with questions open does not say "Questions are off" or "Not live"', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(
    <GuestFollowing
      view={view}
      state={qaState(openRoom)}
      status="live"
      setListening={noListening}
    />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  await expect(slide.getByTestId(QA.slide)).toHaveCount(1);
  await expect(slide.getByTestId(QA.title)).toHaveText('Questions from the room');
  await expect(page.getByRole('button', { name: 'Go to questions' })).toBeVisible();
  await expect(slide.getByTestId(QA.off)).toHaveCount(0);
  await expect(slide.getByTestId(QA.notLive)).toHaveCount(0);
  await expect(slide.getByTestId(QA.notLivePill)).toHaveCount(0);
  await expect(page.getByText('Questions are off')).toHaveCount(0);
});

test('a live qa slide whose room has no round says "Questions are off"', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const room = { ...openRoom, round: null, questions: 'off' as const, listRevision: 0 };
  await mount(
    <GuestFollowing view={view} state={qaState(room)} status="live" setListening={noListening} />,
  );
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  await expect(slide.getByTestId(QA.off)).toContainText('Questions are off');
  await expect(slide.getByTestId(QA.notLive)).toHaveCount(0);
});

test('GuestFollowing_WhenFollowing_ShouldGiveSetListeningToListenProvider', async ({
  mount,
  page,
}) => {
  // In the app the provider announces the joined page over the bridge. setListening itself is a required prop, so
  // dropping it fails type-check; its real pass-through is proved in listen/ListenAudience.test.tsx.
  await page.setViewportSize({ width: 390, height: 844 });
  await installAppBridge(page);
  await mount(<GuestFollowingHarness view={view} status="live" captionsState={LIVE_CAPTIONS} />);
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await expect
    .poll(() => appPosts(page))
    .toContainEqual(expect.objectContaining({ type: 'guestReady', showsListen: false }));
});

test('GuestFollowing_WhenNotLive_ShouldNotAnnounceTheGuestToTheApp', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installAppBridge(page);
  await mount(
    <GuestFollowingHarness view={view} status="connecting" captionsState={LIVE_CAPTIONS} />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  // The layout store posts guestLayout when it mounts, live or not (C7); only the guest announcements stay quiet.
  const posts = await appPosts(page);
  expect(posts.filter((post) => post.type !== 'guestLayout')).toEqual([]);
});

test('MirroredSlide_WhenReaderIsPseudo_ShouldKeepTheDeckPrimary', async ({ mount, page }) => {
  const slideText = () => page.getByTestId(GUEST_TEST_IDS.slide).innerText();
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
    { hooksConfig: { lang: 'en' } },
  );
  const inEnglish = await slideText();
  await page.reload();
  // The pseudo-language stands in for a reader whose words differ from the deck's: the card below the slide changes, the
  // slide's own words stay those of the deck's primary language.
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
    { hooksConfig: { lang: 'x-pseudo' } },
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).not.toHaveText(
    'Nothing to answer yet',
  );
  expect(await slideText()).toBe(inEnglish);
});

test('MirroredSlide_WhenReaderIsThai_ShouldKeepTheDeckPrimary', async ({ mount, page }) => {
  // The th catalogue is still empty, so this asserts the language attributes, not the words: the shell is Thai while the
  // mirrored slide stays in the deck's primary, English.
  // The slide is in English (the deck's primary): the canvas carries that as its lang.
  const state = { ...view.state, language: { code: 'en', fallbackLines: 0 } };
  await mount(
    <GuestFollowing view={view} state={state} status="live" setListening={noListening} />,
    { hooksConfig: { lang: 'th' } },
  );
  await expect(page.locator('html')).toHaveAttribute('lang', 'th');
  const slide = page.getByTestId(GUEST_TEST_IDS.slide).getByTestId('slide-3');
  await expect(slide).toHaveCount(1);
  expect(await slide.evaluate((el) => el.closest('[lang]')?.getAttribute('lang'))).toBe('en');
});

test('GuestFollowing_WhenReaderIsJapanese_ShouldShowSlideCounterThroughT', async ({
  mount,
  page,
}) => {
  await mount(
    <GuestFollowing view={view} state={view.state} status="live" setListening={noListening} />,
    { hooksConfig: { lang: 'ja' } },
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.progress)).toHaveText('3 / 12');
  // Read from the ja catalogue, not typed here, so the check follows the translation.
  const counter = createI18n('ja').t('Slide {index} of {count}', { index: 3, count: 12 });
  expect(counter).toContain('3');
  await expect(page.getByText(counter, { exact: true })).toHaveText(counter);
  await expect(page.getByText(/\{(index|count)\}/)).toHaveCount(0);
});

// The sideways hint on the guest page, as activities come and go under it.
async function guestPageAt(page: Page, mount: Mount, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await stubPollApi(page, { view: questionGuestView('scales'), hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  return hub;
}
const hintOf = (page: Page) => page.getByTestId(GUEST_TEST_IDS.portraitHint);
const questionCard = (page: Page) => page.getByTestId(CARD.scroll);

test('puts the sideways hint off while a question is on, and brings it back after', async ({
  mount,
  page,
}) => {
  const hub = await guestPageAt(page, mount);
  await expect(hintOf(page)).toBeVisible();

  for (const phase of ['draft', 'open', 'closed'] as const) {
    hub.pushActivity(questionActivity('scales', { phase }));
    await expect(questionCard(page)).toBeVisible();
    await expect(hintOf(page)).toBeHidden();
  }

  hub.pushActivity(null);
  await expect(questionCard(page)).toHaveCount(0);
  await expect(hintOf(page)).toBeVisible();
});

test('puts the sideways hint off while a poll is open', async ({ mount, page }) => {
  const hub = await guestPageAt(page, mount);

  hub.pushActivity(pollActivity());

  await expect(page.getByRole('region', { name: 'Poll' })).toBeVisible();
  await expect(hintOf(page)).toBeHidden();

  hub.pushActivity(pollActivity('closed'));
  await expect(hintOf(page)).toBeVisible();
});

test('counts a turn while the sideways hint is put off as having seen it', async ({
  mount,
  page,
}) => {
  const hub = await guestPageAt(page, mount);
  hub.pushActivity(questionActivity('scales'));
  await expect(questionCard(page)).toBeVisible();

  await page.setViewportSize({ width: 844, height: 390 });
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('sw.landscapeHint')))
    .not.toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  hub.pushActivity(null);

  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
  await expect(hintOf(page)).toHaveCount(0);
});

for (const type of ['scales', 'ranking', 'points'] as const) {
  test(`moves the focus from the sideways hint to the words of a ${type} question, not an answer`, async ({
    mount,
    page,
  }) => {
    const hub = await guestPageAt(page, mount);
    const activity = questionActivity(type);
    const api = await stubPollApi(page, {
      view: { activity, mine: null, tally: null, joinedLate: false },
      hub,
    });
    await page.getByTestId(GUEST_TEST_IDS.portraitHintClose).focus();

    hub.pushActivity(activity);

    const question = page.getByRole('heading', { name: activity.question });
    await expect(question).toBeFocused();
    await expect(hintOf(page)).toBeHidden();
    // What the card holds, once the guest's own answer has been read and the input takes taps.
    const progress = page.getByTestId(CARD.progress);
    await expect(progress).toBeVisible();
    const before = [await progress.textContent(), await questionCard(page).innerHTML()];
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    expect([await progress.textContent(), await questionCard(page).innerHTML()]).toEqual(before);
    await expect(question).toBeFocused();
    expect(api.questionAnswers).toEqual([]);
    expect(await page.evaluate(() => window.localStorage.getItem('sw.landscapeHint'))).toBeNull();
    hub.pushActivity(null);
    await expect(hintOf(page)).toBeVisible();
  });
}

test('gives a question’s card its whole height on a 360 × 740 phone, for the page to scroll', async ({
  mount,
  page,
}) => {
  const hub = await guestPageAt(page, mount, 360, 740);

  hub.pushActivity(questionActivity('scales'));

  await expect(questionCard(page)).toBeVisible();
  await expect
    .poll(() => questionCard(page).evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.scrollingElement!.scrollHeight - document.scrollingElement!.clientHeight,
      ),
    )
    .toBeGreaterThan(0);
});

test('keeps the slide above a quick choice card, small while it is open', async ({
  mount,
  page,
}) => {
  const hub = await guestPageAt(page, mount);
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  const full = (await slide.boundingBox())!.width;

  hub.pushActivity(quickPollActivity('yesNo'));

  await expect(page.getByTestId(QUICK.choice)).toBeVisible();
  await expect(slide).toBeVisible();
  await expect.poll(async () => (await slide.boundingBox())!.height).toBeLessThanOrEqual(96);
  await expect(hintOf(page)).toBeHidden();

  hub.pushActivity(quickPollActivity('yesNo', 'closed'));

  await expect.poll(async () => (await slide.boundingBox())!.width).toBe(full);
  await expect(hintOf(page)).toBeHidden();
});

for (const [height, slideHeight, notes] of [
  [568, 64, 0],
  [740, 96, 1],
] as const) {
  test(`makes room above a quick poll on a phone ${height} px high`, async ({ mount, page }) => {
    const hub = await guestPageAt(page, mount, 360, height);
    const slide = page.getByTestId(GUEST_TEST_IDS.slide);
    const note = page.getByTestId(GUEST_TEST_IDS.fallbackNote);
    await expect(note).toBeVisible();

    hub.pushActivity(quickPollActivity('yesNo'));

    await expect(page.getByTestId(QUICK.choice)).toBeVisible();
    await expect
      .poll(async () => Math.round((await slide.boundingBox())!.height))
      .toBe(slideHeight);
    await expect(note).toBeVisible({ visible: notes === 1 });

    // A question's card keeps the slide and the note as they are.
    hub.pushActivity(questionActivity('scales'));

    await expect(questionCard(page)).toBeVisible();
    await expect.poll(async () => Math.round((await slide.boundingBox())!.height)).toBe(96);
    await expect(note).toBeVisible();
  });
}

test('puts the sideways hint off while a word cloud is open', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const current = {
    ...view.state.current!,
    layout: 'word-cloud' as const,
    slots: { question: 'One word for today?' },
  };
  const state = { ...view.state, current };
  await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await stubOpenResponses(page, {
    slide: current.index,
    view: {
      kind: 'word-cloud',
      question: 'One word for today?',
      phase: 'open',
      round: 'round_1',
      number: 1,
      revision: 1,
      revealed: true,
      guests: 0,
      mineWords: [],
    },
  });

  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });

  await expect(page.getByTestId(OPEN.input).first()).toBeEnabled();
  await expect(hintOf(page)).toBeHidden();
});

for (const layout of ['word-cloud', 'open-text'] as const) {
  const cloud = layout === 'word-cloud';
  test(`GuestFollowing_WhenASendSucceedsOn${cloud ? 'AWordCloud' : 'AnOpenQuestion'}_ShouldShowItWasSentWithoutScrolling`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const current = { ...view.state.current!, layout, slots: { question: 'One word for today?' } };
    const state = { ...view.state, current };
    const hub = await stubDeckHub(page, { audience: { state } });
    await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
    const round = {
      phase: 'open' as const,
      round: 'round_1',
      number: 1,
      revision: 1,
      revealed: false,
      guests: 0,
      question: 'One word for today?',
    };
    await stubOpenResponses(page, {
      slide: current.index,
      view: cloud
        ? { ...round, kind: 'word-cloud', mineWords: [] }
        : { ...round, kind: 'open-text', mineText: '' },
    });
    await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
    const box = page.getByTestId(OPEN.input).first();
    await expect(box).toBeEnabled();
    const slide = page.getByTestId(GUEST_TEST_IDS.slide);
    await expect.poll(async () => (await slide.boundingBox())!.height).toBeLessThanOrEqual(96);

    await box.fill('Calm');
    await page.getByTestId(OPEN.submit).click();

    const sent = page.getByTestId(OPEN.sent);
    await expect(sent).toHaveText('Answer sent');
    await expect(sent).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(OPEN.mine)).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(OPEN.mine)).toHaveText('Calm');
    await expect(box).toBeFocused();

    await box.fill('Glad');
    await expect(sent).toHaveText('');

    await page.getByTestId(OPEN.submit).click();
    await expect(sent).toHaveText('Answer sent');

    // The round closes: the slide is full size again.
    const closed = {
      phase: 'closed' as const,
      round: 'round_1',
      number: 1,
      revision: 2,
      slide: current.index,
      guests: 1,
    };
    if (cloud) hub.pushWordCloud({ ...closed, type: 'wordCloud', words: [] } as never);
    else hub.pushOpenText({ ...closed, type: 'openText', answers: [] } as never);
    await expect.poll(async () => (await slide.boundingBox())!.height).toBeGreaterThan(150);
    await expect(sent).toHaveCount(0);
  });
}
