import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { SLIDE_CLOCK_TEST_IDS } from '../../time/testIds';
import { stubApi } from '../../test-support/stubApi';
import { HARD_SLOTS, SLOTS, view } from './stageSpec.data';
import { QuizAt } from './stageSpec.helpers';
import { QUIZ_SLIDE_TEST_IDS as IDS, quizTileCorrectTestId, quizTileCountTestId } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const ring = (page: Page) => page.getByTestId(SLIDE_CLOCK_TEST_IDS.ring);
const counts = (page: Page) => page.locator('[data-testid^="quiz-tile-count-"]');

// A thousand answers to the hardest question, all of them right.
const thousand = view(
  'shownRight',
  { gotRight: 1000 },
  { answered: 1000, counts: [0, 1000, 0, 0] },
);

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('shows the answers only when the question opens', async ({ mount, page }) => {
  const component = await mount(<QuizAt control={view('waiting')} slots={SLOTS} />);
  const tiles = page.getByTestId(IDS.tile);
  await expect(page.getByTestId(IDS.question)).toHaveText(SLOTS.questions[0]!.question);
  await expect(page.getByTestId(IDS.waiting)).toHaveText(
    'The question starts when Sam Rivera is ready',
  );
  await expect(tiles).toHaveCount(0);
  await expect(page.getByTestId(IDS.getReady)).toHaveCount(0);
  await expect(page.getByTestId(IDS.status)).toHaveCount(0);

  await component.update(<QuizAt control={view('ready')} slots={SLOTS} />);
  await expect(page.getByTestId(IDS.getReady)).toHaveText('3');
  await expect(page.getByTestId(IDS.status)).toHaveText('Get ready');
  await expect(page.getByTestId('layout-quiz')).toContainText('The answers appear with the clock');
  await expect(tiles).toHaveCount(0);
  await expect(ring(page)).toHaveCount(0);

  await component.update(<QuizAt control={view('open')} slots={SLOTS} />);
  await expect(tiles).toHaveText([
    'AFind out who wrote it',
    'BRoll it back',
    'CWrite a fix',
    'DAsk in the team chat',
  ]);
  await expect(page.getByTestId(IDS.status)).toHaveText('Open');
  await expect(page.getByTestId(IDS.getReady)).toHaveCount(0);
  await expect(ring(page)).toBeVisible();
});

test('counts 3, 2, 1 and waits for the state that opens the question', async ({ mount, page }) => {
  await page.clock.install();
  const receivedAt = await page.evaluate(() => performance.now());
  await mount(<QuizAt control={view('ready', { receivedAt })} slots={SLOTS} />);
  const digit = page.getByTestId(IDS.getReady);
  await page.clock.runFor(100);
  await expect(digit).toHaveText('3');
  await page.clock.runFor(1000);
  await expect(digit).toHaveText('2');
  await page.clock.runFor(1000);
  await expect(digit).toHaveText('1');
  await page.clock.runFor(5000);
  await expect(digit).toHaveText('1');
  await expect(page.getByTestId(IDS.tile)).toHaveCount(0);
});

test('shows no counts until the answer is shown', async ({ mount, page }) => {
  const component = await mount(<QuizAt control={view('open')} slots={SLOTS} />);
  const layout = page.getByTestId('layout-quiz');
  await expect(page.getByTestId(IDS.tile)).toHaveCount(4);
  await expect(page.getByTestId(IDS.answered)).toHaveText('15 answers');
  await expect(page.getByTestId(IDS.locked)).toHaveText(
    'The answer shows when Sam Rivera reveals it',
  );
  await expect(counts(page)).toHaveCount(0);

  await component.update(<QuizAt control={view('closedAnswered')} slots={SLOTS} />);
  await expect(page.getByTestId(IDS.status)).toHaveText('Closed');
  await expect(page.getByTestId(IDS.tile)).toHaveCount(4);
  await expect(ring(page)).toHaveCount(0);
  await expect(counts(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.gotRight)).toHaveCount(0);
  await expect(layout).not.toContainText('Correct');

  await component.update(<QuizAt control={view('shownRight')} slots={SLOTS} />);
  await expect(counts(page)).toHaveText(['0', '31', '7', '0']);
  await expect(page.getByTestId(quizTileCorrectTestId(1))).toHaveText('Correct');
  await expect(page.getByTestId(IDS.tile).nth(1).locator('svg')).toHaveCount(1);
  await expect(page.locator('[data-testid^="quiz-tile-correct-"]')).toHaveCount(1);
  await expect(page.getByTestId(IDS.gotRight)).toHaveText('31 of 38 got it right');
  await expect(page.getByTestId(IDS.locked)).toHaveCount(0);
});

test('shows the answer to a true-or-false question', async ({ mount, page }) => {
  await mount(<QuizAt control={view('shownTrueFalse')} slots={SLOTS} />);
  await expect(page.getByTestId(IDS.tile)).toHaveCount(2);
  await expect(counts(page)).toHaveText(['28', '10']);
  await expect(page.getByTestId(quizTileCorrectTestId(0))).toHaveText('Correct');
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`grows the bars once, motion ${reducedMotion}`, async ({ mount, page }) => {
    await page.emulateMedia({ reducedMotion });
    await mount(<QuizAt control={view('shownRight')} slots={SLOTS} />);
    const bars = page.getByTestId(IDS.tile).locator('i');
    await expect(bars).toHaveCount(4);
    const played = await bars.evaluateAll((items) =>
      items.map((item) => {
        const { animationName, animationIterationCount } = getComputedStyle(item);
        return `${animationName === 'none' ? 'still' : 'grows'} ${animationIterationCount}`;
      }),
    );
    expect(played).toEqual(Array(4).fill(reducedMotion === 'reduce' ? 'still 1' : 'grows 1'));
  });
}

test('keeps the longest question clear of the ring', async ({ mount, page }) => {
  const component = await mount(<QuizAt control={view('open')} slots={HARD_SLOTS} />);
  const box = async (testId: string) => (await page.getByTestId(testId).boundingBox())!;
  // The answers fit the body, and the footer ends on the slide.
  const fits = async () => {
    await page.evaluate(() => document.fonts.ready);
    const frame = await box('slide-frame');
    const body = (await page.locator('.sw-body').boundingBox())!;
    const list = (await page.locator('.sw-body > ol').boundingBox())!;
    const status = await box(IDS.status);
    expect(list.y).toBeGreaterThanOrEqual(body.y - 1);
    expect(list.y + list.height).toBeLessThanOrEqual(body.y + body.height + 1);
    expect(status.y + status.height).toBeLessThanOrEqual(frame.y + (frame.height * 996) / 1080);
  };

  await expect(page.getByTestId(IDS.tile)).toHaveCount(4);
  await expect(page.getByTestId(IDS.join)).toBeVisible();
  const clock = await box(SLIDE_CLOCK_TEST_IDS.ring);
  const heading = await box(IDS.question);
  const join = await box(IDS.join);
  expect(heading.x + heading.width).toBeLessThanOrEqual(clock.x);
  expect(join.y + join.height).toBeLessThanOrEqual(clock.y);
  for (const tile of await page.getByTestId(IDS.tile).all()) {
    expect((await tile.boundingBox())!.y).toBeGreaterThanOrEqual(clock.y + clock.height);
  }
  await fits();

  await component.update(<QuizAt control={thousand} slots={HARD_SLOTS} />);
  await expect(counts(page)).toHaveText(['0', '1,000', '0', '0']);
  await expect(page.getByTestId(IDS.gotRight)).toHaveText('1,000 of 1,000 got it right');
  await fits();
});

for (const palette of ['cobalt', 'midnight']) {
  const states = {
    waiting: view('waiting'),
    ready: view('ready'),
    open: view('open'),
    closed: view('closedAnswered'),
    shown: view('shownRight'),
  };
  for (const [state, control] of Object.entries(states)) {
    test(`screenshot: a quiz question ${state}, ${palette}`, async ({ mount, page }) => {
      await mount(<QuizAt control={control} slots={SLOTS} palette={palette} />);
      await expect(page.getByTestId(IDS.question)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`question-${state}-${palette}.png`, {
        animations: 'disabled',
      });
    });
  }
}

for (const [state, control] of Object.entries({ open: view('open'), shown: thousand })) {
  test(`screenshot: the longest quiz question ${state}`, async ({ mount, page }) => {
    await mount(<QuizAt control={control} slots={HARD_SLOTS} />);
    await expect(page.getByTestId(IDS.tile)).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`question-longest-${state}.png`, {
      animations: 'disabled',
    });
  });

  test(`screenshot: a quiz question ${state} in forced colours`, async ({ mount, page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await mount(<QuizAt control={control} slots={SLOTS} />);
    await expect(page.getByTestId(IDS.tile)).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`question-forced-${state}.png`, {
      animations: 'disabled',
    });
  });
}

test('screenshot: a true-or-false question shown', async ({ mount, page }) => {
  await mount(<QuizAt control={view('shownTrueFalse')} slots={SLOTS} />);
  await expect(page.getByTestId(quizTileCountTestId(1))).toHaveText('10');
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('question-true-false.png', { animations: 'disabled' });
});
