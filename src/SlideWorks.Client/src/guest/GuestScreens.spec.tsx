import { test, expect } from '@playwright/experimental-ct-react';
import {
  audienceState,
  guestTranslations,
  guestView,
  translationsOff,
} from '../test-support/fixtures/guestStates';
import { OFFLINE_JITTER_MS, OFFLINE_RETRY_MS } from './GuestOffline';
import { GuestScreens } from './GuestScreens';
import { GUEST_TEST_IDS } from './testIds';
import type { GuestLanguageControl } from './language/useGuestLanguage';

test.use({ viewport: { width: 390, height: 844 } });

const noListening = () => Promise.resolve();

const noop = () => {};

test('lobby phase → the lobby, with no deck logo', async ({ mount, page }) => {
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
});

test('ended phase → thanks, with the slides link as a plain anchor when deckUrl is set', async ({
  mount,
  page,
}) => {
  const view = guestView('ended');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.endedSlides)).toHaveAttribute('href', view.deckUrl!);
});

test('ended phase with no deckUrl → no slides link', async ({ mount, page }) => {
  const view = { ...guestView('ended'), deckUrl: null };
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.endedSlides)).toHaveCount(0);
});

test('live phase → "you\'re in" first', async ({ mount, page }) => {
  const view = guestView('live');
  await mount(
    <GuestScreens
      view={view}
      state={audienceState()}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
});

test('offline status → the offline screen, and Try now calls onRetry', async ({ mount, page }) => {
  const view = guestView('live');
  let retries = 0;
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="offline"
      onRetry={() => retries++}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.offline)).toBeVisible();
  await page.getByTestId(GUEST_TEST_IDS.offlineRetry).click();
  expect(retries).toBe(1);
});

test('ended phase wins over offline status → the thank-you screen', async ({ mount, page }) => {
  const view = guestView('ended');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="offline"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.offline)).toHaveCount(0);
});

test('the offline screen stays through connecting, keeps backing off, and goes when live again', async ({
  mount,
  page,
}) => {
  // Installed and paused before mount: an installed clock runs in real time until it is paused, so a slow mount would
  // eat into the waits these tests drive with runFor.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const view = guestView('lobby');
  let retries = 0;
  const screens = (status: 'offline' | 'connecting' | 'live') => (
    <GuestScreens
      view={view}
      state={view.state}
      status={status}
      onRetry={() => retries++}
      setListening={noListening}
    />
  );
  const component = await mount(screens('offline'));
  await page.clock.runFor(OFFLINE_RETRY_MS + OFFLINE_JITTER_MS + 100);
  expect(retries).toBe(1);

  // The re-read worked, so the hook says connecting; the offline screen must not unmount (its backoff would restart).
  await component.update(screens('connecting'));
  await expect(page.getByTestId(GUEST_TEST_IDS.offline)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toHaveCount(0);
  // The next attempt waits the doubled base, not 5 s again.
  await page.clock.runFor(OFFLINE_RETRY_MS + OFFLINE_JITTER_MS);
  expect(retries).toBe(1);
  await page.clock.runFor(OFFLINE_RETRY_MS + OFFLINE_JITTER_MS);
  expect(retries).toBe(2);

  await component.update(screens('live'));
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.offline)).toHaveCount(0);
});

test('reconnecting status → the banner over the last screen', async ({ mount, page }) => {
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="reconnecting"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.reconnecting)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
});

test('privacy sheet → says what a quiz shares, and focus returns to the footer button on close', async ({
  mount,
  page,
}) => {
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  const open = page.getByTestId(GUEST_TEST_IDS.privacyOpen);
  await open.click();
  const sheet = page.getByTestId(GUEST_TEST_IDS.privacySheet);
  await expect(sheet.locator('li')).toHaveText([
    'No account. We keep a random ID in this browser so you count once.',
    'In a quiz, the room sees the name you pick and your points.',
    'In a quiz, the presenter can see what you answered.',
    'Your quiz name and answers are kept with this session.',
    'Outside a quiz, the presenter sees totals, not who answered what.',
    'No ads, no trackers, no third-party scripts.',
    'Your answers are kept with this session and deleted with it.',
  ]);
  await expect(page.getByTestId(GUEST_TEST_IDS.privacyClose)).toBeFocused();
  await page.getByTestId(GUEST_TEST_IDS.privacyClose).click();
  await expect(sheet).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('phone at 360px → nothing scrolls sideways', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const view = guestView('ended');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});

// 4rem, the shell's top pad: tall enough to clear an iPhone 16 status bar (and the Android phones that draw the same way).
const STATUS_BAR_PAD_PX = 64;

test('the top chips sit clear of a phone status bar', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const view = guestView('live');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await page.clock.runFor(2100);
  const chip = await page.getByTestId(GUEST_TEST_IDS.chip).boundingBox();
  expect(chip!.y).toBeGreaterThanOrEqual(STATUS_BAR_PAD_PX);
});

test('a short landscape screen gives the top pad back so the slide can fill it', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  const shell = page.getByTestId(GUEST_TEST_IDS.lobby).locator('..');
  expect(await shell.evaluate((el) => getComputedStyle(el).paddingTop)).toBe('0px');
});

test('the shell paints the night surface, not a transparent background', async ({
  mount,
  page,
}) => {
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  const shell = page.getByTestId(GUEST_TEST_IDS.lobby).locator('..');
  expect(await shell.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('gradient');
});

test('the offline screen fills the screen on the night surface', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const view = guestView('live');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="offline"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  const offline = page.getByTestId(GUEST_TEST_IDS.offline);
  expect(
    await offline.evaluate((el) => getComputedStyle(el.parentElement!).backgroundImage),
  ).toContain('gradient');
  const box = await offline.boundingBox();
  expect(box!.height).toBeGreaterThan(600);
});

test('the offline screen retries by itself after the base wait plus a random extra', async ({
  mount,
  page,
}) => {
  // Installed and paused before mount: an installed clock runs in real time until it is paused, so a slow mount would
  // eat into the waits these tests drive with runFor.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const view = guestView('live');
  let retries = 0;
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="offline"
      onRetry={() => retries++}
      setListening={noListening}
    />,
  );
  await page.clock.runFor(OFFLINE_RETRY_MS - 100);
  expect(retries).toBe(0);
  await page.clock.runFor(OFFLINE_JITTER_MS + 200);
  expect(retries).toBe(1);
  // The next wait is longer (it doubles), so the base alone is not enough.
  await page.clock.runFor(OFFLINE_RETRY_MS);
  expect(retries).toBe(1);
});

test('the lobby with a long title and presenter name does not scroll sideways at 360 px', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const view = {
    ...guestView('lobby'),
    deckTitle:
      'A very long deck title that keeps going well past the width of a phone screen'.repeat(2),
    presenterName: 'Maximilian Alexander Featherstonehaugh-Cholmondeley the Third',
  };
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('"You\'re in" shows for 2 seconds, then the slide mirror', async ({ mount, page }) => {
  // Installed and paused before mount: an installed clock runs in real time until it is paused, so a slow mount would
  // eat into the waits these tests drive with runFor.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const view = guestView('live');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
  await page.clock.runFor(1900);
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
  await page.clock.runFor(200);
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toHaveCount(0);
});

test('translations off: the slide mirror does not wait for the hub to answer the join', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const view = translationsOff();
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="connecting"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
  await page.clock.runFor(2100);
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
});

test('a phone that wants another language holds "You\'re in" until the hub answers', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const view = guestView('live');
  const language: GuestLanguageControl = {
    translations: guestTranslations(),
    current: 'th',
    wanted: 'th',
    fallbackLines: 0,
    banner: false,
    dismissBanner: noop,
    pick: () => Promise.resolve(),
  };
  const screens = (status: 'connecting' | 'live') => (
    <GuestScreens
      view={view}
      state={view.state}
      status={status}
      onRetry={noop}
      setListening={noListening}
      language={language}
    />
  );
  const component = await mount(screens('connecting'));
  await page.clock.runFor(5000);
  await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
  await component.update(screens('live'));
  await page.clock.runFor(2100);
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
});

test('the joined screen keeps the main landmark and a status inside it', async ({
  mount,
  page,
}) => {
  const view = guestView('live');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText("You're in");
});

test('the offline retry button name contains its visible text, and "Guest" shows once in the footer', async ({
  mount,
  page,
}) => {
  const view = guestView('live');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="offline"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page.getByRole('button', { name: /Try now/ })).toBeVisible();
  await expect(page.locator('footer')).toContainText('Guest · no account');
  await expect(page.locator('footer')).not.toContainText('Guest · Privacy');
  expect((await page.locator('footer').innerText()).match(/Guest/g)).toHaveLength(1);
});

test('the privacy sheet closes with Escape and focus returns to the footer button', async ({
  mount,
  page,
}) => {
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  const open = page.getByTestId(GUEST_TEST_IDS.privacyOpen);
  await open.click();
  await expect(page.getByTestId(GUEST_TEST_IDS.privacySheet)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId(GUEST_TEST_IDS.privacySheet)).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('needs_cookies status → the cookies screen, and its button retries', async ({
  mount,
  page,
}) => {
  const view = guestView('live');
  let retries = 0;
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="needs_cookies"
      onRetry={() => retries++}
      setListening={noListening}
    />,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.needsCookies)).toContainText('needs cookies');
  await page.getByTestId(GUEST_TEST_IDS.needsCookiesRetry).click();
  expect(retries).toBe(1);
});

test('screenshot: lobby at phone width', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const view = guestView('lobby');
  await mount(
    <GuestScreens
      view={view}
      state={view.state}
      status="live"
      onRetry={noop}
      setListening={noListening}
    />,
  );
  await expect(page).toHaveScreenshot('guest-lobby.png');
});
