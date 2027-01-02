import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PollControlView } from '../../polls/types';
import { POLL_SLIDE_TEST_IDS } from '../../polls/testIds';
import { QUESTION_SLIDE_TEST_IDS } from '../../questions/slides/testIds';
import { JoinProvider } from '../../slides/JoinContext';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { deckPlay } from '../../test-support/fixtures/screens';
import { SLIDE_CLOCK_TEST_IDS as IDS } from '../testIds';
import type { RoundClock } from '../types';

test.use({ viewport: { width: 1920, height: 1080 } });

// 120 characters, the longest a question's two lines are budgeted for.
const LONG =
  'Thinking about the last three months of work, which of these would you fix first if the choice and the time were yours??';
const SHORT = 'Which first?';
// 107 characters: one line too long for 60 px beside the ring, though not without it.
const LONGISH =
  'Thinking about the last three months of work, which of these would you fix first if the choice were yours??';
// 120 characters of wide letters, which takes the question down to its smallest size.
const WIDE = 'WWWWWWWW '.repeat(13).trim();

// A clock that stands still: it "arrives" later than any performance.now(), so none of its time has passed.
const clockWith = (secondsLeft: number): RoundClock => ({
  closesAt: secondsLeft * 1000,
  limitMs: 60_000,
  now: 0,
  receivedAt: Number.MAX_SAFE_INTEGER,
});

const pollWith = (clock: RoundClock | undefined) =>
  pollControlView('open', { roomSeesCounts: true, clock });
const rankingWith = (clock: RoundClock | undefined) => questionControlView('ranking', { clock });

function slide(
  layout: 'poll' | 'ranking',
  control: PollControlView,
  { question, palette = 'cobalt' }: { question?: string; palette?: string } = {},
) {
  const slots = { ...LAYOUT_SLOTS[layout], ...(question === undefined ? {} : { question }) };
  return (
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner={false}>
      <PollScreenFixture control={control}>
        <SlideRenderer
          slide={
            {
              number: control.slide,
              layout,
              part: null,
              deepDive: false,
              slots,
            } as RenderableSlide
          }
          deck={{
            title: 'Ship smaller',
            author: 'Sam Rivera',
            parts: [],
            deepDives: [],
            look: lookViewOf('talk', palette),
          }}
          total={6}
          step={0}
        />
      </PollScreenFixture>
    </JoinProvider>
  );
}

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

for (const [layout, controlWith] of [
  ['poll', pollWith],
  ['ranking', rankingWith],
] as const) {
  test(`draws the ring while a round with a limit is open: ${layout}`, async ({ mount, page }) => {
    const view = await mount(slide(layout, controlWith(clockWith(42))));

    const ring = page.getByTestId(IDS.ring);
    await expect(ring).toHaveAccessibleName('42 seconds left');
    await expect(page.getByTestId(IDS.seconds)).toHaveText('42');
    const { width, height, x } = await box(page, IDS.ring);
    expect([width, height, x + width]).toEqual([150, 150, 1800]);

    // The next poll has no limit, or this one has closed: the slide has no ring again.
    await view.update(slide(layout, controlWith(undefined)));
    await expect(ring).toHaveCount(0);
  });

  test(`keeps the question clear of the ring: ${layout}`, async ({ mount, page }) => {
    const ids = layout === 'poll' ? POLL_SLIDE_TEST_IDS : QUESTION_SLIDE_TEST_IDS;
    const view = await mount(slide(layout, controlWith(clockWith(42)), { question: LONG }));
    await page.evaluate(() => document.fonts.ready);

    const sizes: Record<string, number> = {};
    for (const question of [LONG, LONGISH, WIDE, SHORT]) {
      await view.update(slide(layout, controlWith(clockWith(42)), { question }));
      await expect(page.getByTestId(ids.question)).toHaveText(question);
      const ring = await box(page, IDS.ring);
      const heading = await box(page, ids.question);
      const body = (await page.locator('.sw-body').boundingBox())!;
      expect(heading.x + heading.width).toBeLessThanOrEqual(ring.x);
      expect(body.y).toBeGreaterThanOrEqual(ring.y + ring.height);
      // Nothing runs off the slide to make the room.
      expect(body.y + body.height).toBeLessThanOrEqual(1080);
      sizes[question] = await page
        .getByTestId(ids.question)
        .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    }
    // A long question gives up only the size it needs, not all of it down to the floor of 40 px.
    expect(sizes[LONGISH]).toBeGreaterThanOrEqual(55);
    expect(sizes[LONGISH]).toBeLessThan(60);
    expect(sizes[LONG]).toBeGreaterThanOrEqual(50);
    expect(sizes[LONG]).toBeLessThan(55);
    expect(sizes[SHORT]).toBe(60);
  });

  for (const palette of ['cobalt', 'midnight']) {
    test(`screenshot: a ${layout} with the ring, ${palette}`, async ({ mount, page }) => {
      await mount(slide(layout, controlWith(clockWith(42)), { palette }));
      await expect(page.getByTestId(IDS.ring)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${layout}-ring-${palette}.png`);
    });
  }
}

test('turns orange at five seconds and still says the number', async ({ mount, page }) => {
  const view = await mount(slide('poll', pollWith(clockWith(6))));
  const ring = page.getByTestId(IDS.ring);
  const arc = () => ring.locator('circle').last();
  const stroke = () => arc().evaluate((circle) => getComputedStyle(circle).stroke);
  await expect(page.getByTestId(IDS.seconds)).toHaveText('6');
  const before = await stroke();

  await view.update(slide('poll', pollWith(clockWith(5))));

  await expect(page.getByTestId(IDS.seconds)).toHaveText('5');
  await expect(ring).toHaveAccessibleName('5 seconds left');
  const warn = await page.getByTestId('slide-4').evaluate((root) => {
    const probe = root.appendChild(document.createElement('i'));
    probe.style.color = 'var(--sw-warn)';
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  expect(await stroke()).toBe(warn);
  expect(before).not.toBe(warn);
});

test('the ring steps once a second under reduced motion', async ({ mount, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  const receivedAt = await page.evaluate(() => performance.now());
  await mount(slide('poll', pollWith({ ...clockWith(30), receivedAt })));
  const arc = page.getByTestId(IDS.ring).locator('circle').last();
  const shareNum = async () => {
    const val = await arc.getAttribute('stroke-dasharray');
    return val === null ? 0 : parseFloat(val);
  };

  // Settle past any initial-drift ticks, then take three samples one second apart.
  await page.clock.runFor(2000);
  const v1 = await shareNum();

  await page.clock.runFor(1000);
  const v2 = await shareNum();

  await page.clock.runFor(1000);
  const v3 = await shareNum();

  // Each second must shrink the ring by the same non-zero amount.
  const step = v1 - v2;
  expect(step).toBeGreaterThan(0);
  expect(v2 - v3).toBeCloseTo(step, 5);
});

test('writes three digits smaller, well clear of the ring', async ({ mount, page }) => {
  await mount(slide('poll', pollWith({ ...clockWith(610), limitMs: 610_000 })));
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId(IDS.seconds)).toHaveText('610');
  const width = await page.getByTestId(IDS.seconds).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().width;
  });
  // The hole is 114 px across.
  expect(width).toBeGreaterThan(50);
  expect(width).toBeLessThan(90);
});
