import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { audienceState } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { SafeAreaHarness } from '../../test-support/listen/SafeAreaHarness';
import { PollChip } from './PollChip';
import { ListeningRail } from './ListeningRail';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import type { ListenControl } from './types';

const LANDSCAPE = { width: 844, height: 390 };
const LISTENING: Partial<ListenControl> = { shown: true, status: 'listening', language: 'th' };

const rail = (overrides: Partial<ListenControl>, left = 0, right = 0) => (
  <SafeAreaHarness left={left} right={right}>
    <FakeListenProvider overrides={{ ...LISTENING, ...overrides }}>
      <ListeningRail />
    </FakeListenProvider>
  </SafeAreaHarness>
);

const box = async (page: Page) => (await page.getByTestId(IDS.rail).boundingBox())!;

test('ListeningRail_WhenOff_ShouldRenderNothing', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(rail({ status: 'off' }));
  await expect(page.getByTestId(IDS.rail)).toHaveCount(0);
});

test('ListeningRail_WhenBarWideEnough_ShouldSitOppositeTheNotch', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(rail({}, 47, 0));
  const onRight = await box(page);
  // The island is on the left, so the rail is in the right-hand bar: past the slide's right edge, inside the bar.
  expect(onRight.x).toBeGreaterThan(LANDSCAPE.width - 75);
  expect(onRight.x + onRight.width).toBeLessThanOrEqual(LANDSCAPE.width);

  await component.update(rail({}, 0, 47));
  const onLeft = await box(page);
  expect(onLeft.x).toBeGreaterThanOrEqual(0);
  expect(onLeft.x + onLeft.width).toBeLessThan(75);
});

test('ListeningRail_WhenNoBar_ShouldShowCornerPill', async ({ mount, page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await mount(rail({}, 0, 0));
  const pill = await box(page);
  expect(pill.y).toBeLessThan(20);
  expect(pill.width).toBeGreaterThan(40);
  expect(pill.x + pill.width).toBeGreaterThan(640 - 20);
});

test('ListeningRail_WhenBarNarrowerThanMinimum_ShouldShowCornerPill', async ({ mount, page }) => {
  // 16:9 plus a sliver: bar = (700 - 640) / 2 = 30 px, under the 36 px minimum.
  await page.setViewportSize({ width: 700, height: 360 });
  await mount(rail({}, 0, 0));
  expect((await box(page)).y).toBeLessThan(20);
});

test('ListeningRail_WhenSkipped_ShouldShowCountForSixSeconds', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(10000);
  await page.setViewportSize(LANDSCAPE);
  // performance.now() is 10000 here, and the skip was at 9000.
  await mount(rail({ skipped: 2, skippedAt: 9000 }));
  const skip = page.getByTestId(IDS.railSkip);
  await expect(skip).toHaveText('↷2');
  await page.clock.runFor(4900);
  await expect(skip).toBeVisible();
  await page.clock.runFor(200);
  await expect(skip).toHaveCount(0);
});

test('ListeningRail_WhenSkipAlreadyOld_ShouldNotFlashOnFirstRender', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60000);
  await page.setViewportSize(LANDSCAPE);
  await mount(rail({ skipped: 3, skippedAt: 1000 }));
  await expect(page.getByTestId(IDS.rail)).toBeVisible();
  await expect(page.getByTestId(IDS.railSkip)).toHaveCount(0);
});

test('ListeningRail_WhenNeverSkipped_ShouldShowNoCount', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(rail({ skipped: 0, skippedAt: null }));
  await expect(page.getByTestId(IDS.rail)).toBeVisible();
  await expect(page.getByTestId(IDS.railSkip)).toHaveCount(0);
});

test('ListeningRail_WhenPausedForHeadphones_ShouldTurnAmber', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(rail({}));
  const railEl = page.getByTestId(IDS.rail);
  await expect(railEl).toHaveAttribute('aria-label', 'Listening in Thai');
  await expect(railEl).toHaveAttribute('data-tone', 'listening');
  await component.update(rail({ status: 'pausedHeadphones' }));
  await expect(railEl).toHaveAttribute('aria-label', 'Paused');
  await expect(railEl).toHaveAttribute('data-tone', 'paused');
  // The amber the component uses (text-amber-300), measured on a probe carrying the same class.
  const [actual, amber] = await railEl.evaluate((el) => {
    const probe = document.createElement('span');
    probe.className = 'text-amber-300';
    document.body.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(el).color, expected];
  });
  expect(actual).toBe(amber);
});

test('screenshot: ListeningRail_WhenListening_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(rail({ skipped: 2, skippedAt: null }, 47, 0));
  await expect(page.getByTestId(IDS.rail)).toHaveScreenshot('listening-rail.png');
});

const QUESTIONS_CLOSED = { ...audienceState().room!, questions: 'closed' as const };
const QUESTIONS_OPEN = { ...audienceState().room!, questions: 'open' as const };

const withPoll = (phase: 'open' | 'closed' | 'draft') => (
  <PollChip state={audienceState({ activity: pollActivity(phase), room: QUESTIONS_CLOSED })} />
);

test('PollChip_WhenPollOpensInLandscape_ShouldShowUntilUpright', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(withPoll('open'));
  const chip = page.getByTestId(IDS.pollChip);
  await expect(chip).toBeVisible();
  await expect(chip).toContainText('Poll open · turn upright to vote');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(chip).toBeHidden();
});

test('PollChip_WhenPollCloses_ShouldHide', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(withPoll('open'));
  await expect(page.getByTestId(IDS.pollChip)).toBeVisible();
  await component.update(withPoll('closed'));
  await expect(page.getByTestId(IDS.pollChip)).toHaveCount(0);
});

test('PollChip_WhenNoPoll_ShouldRenderNothing', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<PollChip state={audienceState({ activity: null, room: QUESTIONS_CLOSED })} />);
  await expect(page.getByTestId(IDS.pollChip)).toHaveCount(0);
});

test('PollChip_WhenQuestionsOpenWithNoPoll_ShouldRenderNothing', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<PollChip state={audienceState({ activity: null, room: QUESTIONS_OPEN })} />);
  await expect(page.getByTestId(IDS.pollChip)).toHaveCount(0);
});

test('ListeningRail_WhenReaderIsThai_ShouldNameLanguageInThai', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(rail({ language: 'en' }), { hooksConfig: { lang: 'th' } });
  await expect(page.getByTestId(IDS.rail)).toHaveAttribute('aria-label', /อังกฤษ/);
});
