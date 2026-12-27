import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollControlLive } from '../../../polls/presenter/PollControlLive';
import { PollStrip } from '../../../polls/presenter/PollStrip';
import type { QuizSample } from '../../../test-support/fixtures/quizStates';
import { pushPollControl } from '../../../test-support/stubPollControlApi';
import { QuizShowProvider } from '../QuizShow';
import { DECK, QUIZ, SLIDES, settle, stubs, unfold, view } from '../standingsSpec.helpers';
import { QUIZ_STRIP_TEST_IDS as STRIP } from '../testIds';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// The phone remote's strip, under the real control provider, at the width of a small phone.
function remote(step: number, toStep: (step: number) => void = () => undefined) {
  return (
    <div style={{ width: 320, background: '#020617', color: '#f1f5f9', padding: '4px 0 12px' }}>
      <PollControlLive deckId={DECK} slide={QUIZ}>
        <QuizShowProvider slides={SLIDES} slide={QUIZ} step={step} toStep={toStep}>
          <PollStrip deckId={DECK} />
        </QuizShowProvider>
      </PollControlLive>
    </div>
  );
}

test.use({ viewport: { width: 320, height: 640 } });

const top = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!.y;

const overflow = (page: Page) =>
  page.getByTestId(STRIP.strip).evaluate((el) => el.scrollWidth - el.clientWidth);

test('runs a whole question from the remote', async ({ mount, page }) => {
  const { hub, api } = await stubs(page, view('waiting', 1));
  const moves: number[] = [];
  await page.clock.install();
  await mount(remote(1, (step) => moves.push(step)));
  await unfold(page);
  const calls = () => api.calls.map((call) => call.call);
  // Where the first button stands, which no phase may move.
  const tops: number[] = [];

  const steps: [string, string, QuizSample | null][] = [
    [STRIP.start, 'Start the question', 'ready'],
    [STRIP.start, 'Start the clock now', 'open'],
    [STRIP.close, 'Close question', 'closedAnswered'],
    [STRIP.answer, 'Show the answer', 'shownRight'],
    [STRIP.next, 'Leaderboard', null],
  ];
  for (const [index, [id, label, then]] of steps.entries()) {
    const button = page.getByTestId(id);
    await expect(button).toHaveText(label);
    tops.push(await top(page, id));
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await settle(page);
    await button.click();
    if (then === null) break;
    await expect.poll(() => calls().length).toBe(index + 1);
    api.setControl(view(then, 1, 200 + index));
    pushPollControl(hub, view(then, 1, 200 + index));
  }

  expect(calls()).toEqual(['start', 'start', 'close', 'answer']);
  await expect.poll(() => moves).toEqual([2]);
  expect(tops).toEqual(tops.map(() => tops[0]));
});

test('keeps the right answer off the remote until it is shown', async ({ mount, page }) => {
  const { hub } = await stubs(page, view('ready', 1));
  await mount(remote(1));
  await unfold(page);
  const strip = page.getByTestId(STRIP.strip);
  const options = view('closedAnswered', 1).options;
  expect(options).toContain('Roll it back');
  expect(view('closedAnswered', 1).quiz!.correct).toBe(2);
  // Connected, so that what is pushed arrives.
  await expect(strip).toBeVisible();

  for (const [index, sample] of (['ready', 'open', 'closedAnswered'] as const).entries()) {
    pushPollControl(hub, view(sample, 1, 200 + index));
    await expect(strip.getByTestId(STRIP.state)).toHaveAttribute(
      'data-phase',
      view(sample, 1).quiz!.phase!,
    );
    await expect(page.getByTestId(IDS.note)).toHaveText(
      'The correct answer isn’t shown here, in case someone sees the phone.',
    );
    const html = await page.content();
    expect(html).toContain(view(sample, 1).question);
    for (const option of options.filter(Boolean)) expect(html).not.toContain(option);
    await expect(page.getByTestId(IDS.correct)).toHaveCount(0);
  }

  pushPollControl(hub, view('shownRight', 1, 300));
  await expect(page.getByTestId(IDS.correct)).toHaveText('Correct: B · Roll it back');
  await expect(page.getByTestId(IDS.note)).toHaveCount(0);

  pushPollControl(hub, view('shownTrueFalse', 1, 400));
  await expect(page.getByTestId(IDS.correct)).toHaveText(/^Correct: (A · True|B · False)$/);
});

test('names the winners only as far as the room has seen them', async ({ mount, page }) => {
  const { hub } = await stubs(page, view('winnersRevealingNone', 4));
  const component = await mount(remote(4));
  await unfold(page);
  const rows = page.getByTestId(IDS.podiumRow);
  const names = view('winnersDone', 7).quiz!.podium!.rows.map((row) => row.name);

  await expect(page.getByTestId(STRIP.next)).toHaveText('Reveal third place');
  await expect(rows).toHaveCount(0);
  const button = await top(page, STRIP.next);
  let html = await page.content();
  expect(html).toContain('Reveal third place');
  for (const name of names) expect(html).not.toContain(name);

  await component.update(remote(5));
  pushPollControl(hub, view('winnersRevealingThird', 5, 200));
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveText(`${names[2]}, 2,110`);
  expect(await top(page, STRIP.next)).toBe(button);
  html = await page.content();
  expect(html).not.toContain(names[0]);
  expect(html).not.toContain(names[1]);

  await component.update(remote(7));
  pushPollControl(hub, view('winnersDone', 7, 300));
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toHaveText(`1. ${names[0]}, 2,550`);
  await expect(page.getByTestId(STRIP.again)).toBeVisible();
  expect(await top(page, STRIP.again)).toBe(button);

  pushPollControl(hub, view('winnersFiveShareFirst', 7, 400));
  await expect(page.getByTestId(IDS.summary)).toHaveText('5 people share first place');
  await expect(page.getByTestId(STRIP.strip)).toContainText('and 2 more');

  pushPollControl(hub, view('winnersNobodyScored', 7, 500));
  await expect(page.getByTestId(IDS.summary)).toHaveText('Nobody scored this time');
  await expect(rows).toHaveCount(0);
});

test('says there is no third place when two played', async ({ mount, page }) => {
  await stubs(page, view('winnersTwoPlayers', 7, 100, { playing: 2 }));
  await mount(remote(7));
  await unfold(page);
  await expect(page.getByTestId(IDS.podiumRow)).toHaveCount(2);
  await expect(page.getByTestId(IDS.noThird)).toHaveText(
    'Only 2 played, so there is no third place.',
  );
});

test('keeps its buttons still while the names open, at 320 px', async ({ mount, page }) => {
  const name = 'W'.repeat(20);
  const up = view('boardUp', 2);
  const [first, ...rest] = up.quiz!.board!.rows;
  await stubs(
    page,
    view('boardUp', 2, 100, { board: { ...up.quiz!.board!, rows: [{ ...first, name }, ...rest] } }),
  );
  await mount(remote(2));
  await unfold(page);
  await expect(page.getByTestId(IDS.summary)).toHaveText(`${name} leads by 30 points.`);
  const button = await top(page, STRIP.next);

  await page.getByTestId(IDS.namesToggle).click();

  await expect(page.getByTestId(IDS.player).first()).toBeVisible();
  expect(await top(page, STRIP.next)).toBe(button);
  const remove = (await page.getByTestId(IDS.remove).first().boundingBox())!;
  expect(Math.min(remove.width, remove.height)).toBeGreaterThanOrEqual(44);
  const toggle = (await page.getByTestId(IDS.namesToggle).boundingBox())!;
  expect(toggle.height).toBeGreaterThanOrEqual(44);
  expect(await overflow(page)).toBe(0);
});

for (const [name, sample, step] of [
  ['start', 'startNamed', 0],
  ['waiting', 'waiting', 1],
  ['get ready', 'ready', 1],
  ['open', 'open', 1],
  ['closed', 'closedAnswered', 1],
  ['shown', 'shownRight', 1],
  ['the leaderboard', 'boardUp', 2],
  ['the winners being revealed', 'winnersRevealingThird', 5],
  ['the winners', 'winnersDone', 7],
] as const) {
  test(`screenshot: the remote on ${name}`, async ({ mount, page }) => {
    await stubs(page, view(sample, step));
    // The clock stands still before the strip is mounted, so a slow machine shows the same seconds left.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(10_000);
    const component = await mount(remote(step));
    await unfold(page);
    await settle(page);
    await expect(page.getByTestId(STRIP.state)).toBeVisible();
    await expect(component).toHaveScreenshot(`quiz-remote-${sample}.png`);
  });
}
