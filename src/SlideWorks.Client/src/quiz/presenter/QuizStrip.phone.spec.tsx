import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { StripRow } from '../../remote/speaker/StripFold';
import { expectTouchSize } from '../../test-support/phone';
import { pushPollControl } from '../../test-support/stubPollControlApi';
import { QuizShowProvider } from './QuizShow';
import { DECK, QUIZ, SLIDES, settle, stubs, unfold, view } from './standingsSpec.helpers';
import { QUIZ_CONFIRM_TEST_IDS as CONFIRM, QUIZ_STRIP_TEST_IDS as STRIP } from './testIds';

// The remote's quiz strip on a phone, folded to one line and open.

test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

// `off` is another phone in control. `shown` false takes the strip away, as a slide with no quiz does.
function remote(step: number, { off = false, shown = true } = {}) {
  return (
    <div style={{ width: 320, background: '#020617', color: '#f1f5f9' }}>
      <PollControlLive deckId={DECK} slide={QUIZ}>
        <QuizShowProvider slides={SLIDES} slide={QUIZ} step={step} toStep={() => undefined}>
          <StripRow disabled={off}>{shown && <PollStrip deckId={DECK} />}</StripRow>
        </QuizShowProvider>
      </PollControlLive>
    </div>
  );
}

const open = (page: Page) =>
  expect(page.getByTestId(STRIP.fold)).toHaveAttribute('aria-expanded', 'true');
const folded = (page: Page) =>
  expect(page.getByTestId(STRIP.fold)).toHaveAttribute('aria-expanded', 'false');

test('folds to one line with the state, the count and the time left', async ({ mount, page }) => {
  const { hub } = await stubs(page, view('waiting', 1));
  await mount(remote(1));
  const fold = page.getByTestId(STRIP.fold);
  const says = async (line: string | RegExp) => {
    await expect(fold).toHaveText(line);
    await expect(fold).toHaveAccessibleName(line);
    await expectTouchSize(fold);
    await folded(page);
    await expect(page.getByTestId(STRIP.strip).getByRole('button')).toHaveCount(1);
    expect((await page.getByTestId(STRIP.strip).boundingBox())!.height).toBeLessThanOrEqual(46);
  };

  await says('Quiz waiting · 38 ready');
  pushPollControl(hub, view('open', 1, 200));
  await says(/^Quiz open · 15 answered · \d+ s left$/);
  pushPollControl(hub, view('closedAnswered', 1, 300));
  await says('Quiz closed · 38 answered');
  pushPollControl(hub, view('boardUp', 2, 400));
  await says(/^Quiz leaderboard · \d+ playing$/);
});

test('starts folded, and keeps the speaker’s choice through the quiz', async ({ mount, page }) => {
  const { hub } = await stubs(page, view('closedAnswered', 1));
  const component = await mount(remote(1));
  await folded(page);
  await unfold(page);

  let seq = 200;
  for (const [sample, step] of [
    ['boardUp', 2],
    ['open', 3],
    ['winnersDone', 7],
  ] as const) {
    // Away, so that the strip is mounted anew.
    await component.update(remote(step, { shown: false }));
    await expect(page.getByTestId(STRIP.strip)).toHaveCount(0);
    pushPollControl(hub, view(sample, step, (seq += 100)));
    await component.update(remote(step));
    await open(page);
  }

  await unfold(page);
  await component.update(remote(7, { shown: false }));
  await component.update(remote(7));
  await folded(page);
});

test('keeps the answer off the folded line, holds presses and keeps focus', async ({
  mount,
  page,
}) => {
  const { hub, api } = await stubs(page, view('open', 1));
  await page.clock.install({ time: 0 });
  await mount(remote(1));
  const fold = page.getByTestId(STRIP.fold);
  const strip = page.getByTestId(STRIP.strip);
  await expect(fold).toBeVisible();
  const options = view('closedAnswered', 1).options.filter(Boolean);
  const hidesAnswer = async () => {
    const line = `${await fold.textContent()} ${await fold.getAttribute('aria-label')}`;
    for (const option of options) expect(line).not.toContain(option);
    expect(line).not.toContain('Correct');
  };
  await hidesAnswer();

  // Folding takes the button that had focus: focus goes to the line.
  await unfold(page);
  await page.getByTestId(STRIP.close).focus();
  await fold.dispatchEvent('click');
  await expect(fold).toBeFocused();

  await unfold(page);
  const close = page.getByTestId(STRIP.close);
  const top = (await close.boundingBox())!.y;
  await page.clock.pauseAt(10_000);
  await close.focus();
  pushPollControl(hub, view('closedAnswered', 1, 200));
  const answer = page.getByTestId(STRIP.answer);
  await expect(answer).toHaveAttribute('aria-disabled', 'true');
  await expect(strip).toBeFocused();
  expect((await answer.boundingBox())!.y).toBe(top);
  await answer.click({ force: true });
  expect(api.calls).toEqual([]);
  await hidesAnswer();
  await settle(page);
  await answer.click();
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['answer']);
});

test('opens for a refused action, with the reason, and asks only from the open strip', async ({
  mount,
  page,
}) => {
  const { api } = await stubs(page, view('open', 1));
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/quiz\/4\/close$/, async (route) => {
    await released;
    await route.abort();
  });
  await mount(remote(1));
  await unfold(page);
  await page.getByTestId(STRIP.close).click();
  await unfold(page);
  await folded(page);
  await expect(page.getByTestId(STRIP.error)).toHaveCount(0);

  release();

  await open(page);
  await expect(page.getByTestId(STRIP.error)).toHaveText(
    "Couldn't close the question. Check your connection and try again.",
  );
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  expect(api.calls).toEqual([]);
});

test('stays folded when a read fails, and says it is not updating', async ({ mount, page }) => {
  await stubs(page, view('open', 1));
  await mount(remote(1));
  const fold = page.getByTestId(STRIP.fold);
  await expect(fold).toContainText('15 answered');

  // A page that shows again with a clock running reads once more.
  await page.route(/\/polls\/4$/, (route) => route.abort());
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  // The count is out of date, so it makes room.
  const line = /^Quiz open · \d+ s left · not updating$/;
  await expect(fold).toHaveText(line);
  await expect(fold).toHaveAccessibleName(line);
  await folded(page);
  await expect(page.getByTestId(STRIP.error)).toHaveCount(0);
});

test('looks off and stays folded while another phone has control', async ({ mount, page }) => {
  await stubs(page, view('open', 1));
  await mount(remote(1, { off: true }));
  const fold = page.getByTestId(STRIP.fold);
  await expect(fold).toBeDisabled();
  await expect(fold).toHaveCSS('outline-style', 'dashed');
  await fold.click({ force: true });
  await folded(page);
});

test('QuizStrip_WhenARefusedActionOpensIt_ShouldHoldPressesOff', async ({ mount, page }) => {
  const { api } = await stubs(page, view('open', 1));
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/quiz\/4\/close$/, async (route) => {
    await released;
    await route.abort();
  });
  await page.clock.install();
  await mount(remote(1));
  await unfold(page);
  await settle(page);
  await page.getByTestId(STRIP.close).click();
  await unfold(page);
  await folded(page);
  await settle(page);

  release();

  await open(page);
  const time = page.getByTestId(STRIP.time);
  await expect(time).toHaveAttribute('aria-disabled', 'true');
  // Forced: a finger does not wait for the button to take presses.
  await time.click({ force: true });
  await settle(page);
  await expect(time).not.toHaveAttribute('aria-disabled');
  expect(api.calls.map((call) => call.call)).toEqual([]);
});
