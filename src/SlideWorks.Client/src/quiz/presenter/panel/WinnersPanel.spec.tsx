import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollControlLive } from '../../../polls/presenter/PollControlLive';
import { PollPanel } from '../../../polls/presenter/PollPanel';
import { pushPollControl } from '../../../test-support/stubPollControlApi';
import { QuizShowProvider } from '../QuizShow';
import { DECK, QUIZ, SLIDES, settle, stubs, view } from '../standingsSpec.helpers';
import { QUIZ_CONFIRM_TEST_IDS as CONFIRM, QUIZ_PANEL_TEST_IDS as PANEL } from '../testIds';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// The panel on the winners, under the real control provider.
function presenter(step: number, toStep: (step: number) => void = () => undefined) {
  return (
    <div style={{ width: 380, background: '#0b1220', color: '#f1f5f9', padding: 12 }}>
      <PollControlLive deckId={DECK} slide={QUIZ}>
        <QuizShowProvider slides={SLIDES} slide={QUIZ} step={step} toStep={toStep}>
          <PollPanel deckId={DECK} />
        </QuizShowProvider>
      </PollControlLive>
    </div>
  );
}

const rows = (page: Page) => page.getByTestId(IDS.podiumRow);

test('reveals each place from the panel', async ({ mount, page }) => {
  const { hub } = await stubs(page, view('winnersRevealingNone', 4));
  const moves: number[] = [];
  const toStep = (step: number) => moves.push(step);
  await page.clock.install();
  const component = await mount(presenter(4, toStep));

  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toHaveText('1. Captain Rollback, 2,550');
  expect(await rows(page).first().textContent()).toContain('1.\u00a0Captain');
  await expect(rows(page).nth(2)).toContainText('3. ');
  await expect(page.getByTestId(IDS.note)).toHaveText('Only you see this until you reveal it.');
  await expect(page.getByTestId(IDS.results)).toHaveCount(0);

  const reveals = [
    ['Reveal third place', 'winnersRevealingThird'],
    ['Reveal second place', 'winnersRevealingSecond'],
    ['Reveal the winner', 'winnersDone'],
  ] as const;
  for (const [index, [label, sample]] of reveals.entries()) {
    const step = 5 + index;
    await expect(page.getByTestId(PANEL.next)).toHaveText(label);
    await settle(page);
    await page.getByTestId(PANEL.next).click();
    await expect.poll(() => moves.at(-1)).toBe(step);
    await component.update(presenter(step, toStep));
    pushPollControl(hub, view(sample, step, 200 + index));
  }

  await expect(page.getByTestId(IDS.note)).toHaveText('The room sees everyone on the podium.');
  await expect(page.getByTestId(IDS.results)).toHaveText('Who picked what (new tab)');
  await expect(page.getByTestId(IDS.results)).toHaveAccessibleName('Who picked what (new tab)');
  await expect(page.getByTestId(IDS.results)).toHaveAttribute('href', '/decks/deck-1/quiz-results');
  await expect(page.getByTestId(PANEL.again)).toHaveText('Play the quiz again');
  await expect(page.getByTestId(PANEL.next)).toHaveCount(0);
});

test('asks before it plays again', async ({ mount, page }) => {
  const done = view('winnersDone', 7);
  const { api } = await stubs(page, done);
  const moves: number[] = [];
  await page.clock.install();
  await mount(presenter(7, (step) => moves.push(step)));

  await page.getByTestId(PANEL.again).click();
  await expect(page.getByTestId(CONFIRM.dialog)).toContainText(
    'Play again from the start? Names stay and points start again.',
  );
  await page.getByTestId(CONFIRM.no).click();
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  expect(api.calls).toEqual([]);

  await settle(page);
  await page.getByTestId(PANEL.again).click();
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => moves).toEqual([0]);
  expect(api.calls).toEqual([{ call: 'again', body: { run: done.quiz!.run } }]);
});

// "Play the quiz again", with its answer held until the test lets it go.
async function playAgainHeld(page: Page) {
  const stubbed = await stubs(page, view('winnersDone', 7));
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/quiz\/4\/again$/, async (route) => {
    await released;
    await route.fallback();
  });
  await page.clock.install();
  const answer = async () => {
    const response = page.waitForResponse(/\/quiz\/4\/again$/);
    release();
    await (await response).finished();
    await page.clock.runFor(100);
  };
  return { ...stubbed, answer };
}

async function confirmAgain(page: Page) {
  await page.getByTestId(PANEL.again).click();
  await page.getByTestId(CONFIRM.yes).click();
}

// The new run's view, which the server sends before it answers.
const restarted = () => view('startNamed', 0, 500);

test('goes to the start when the answer to playing again comes late', async ({ mount, page }) => {
  const { hub, answer } = await playAgainHeld(page);
  const moves: number[] = [];
  await mount(presenter(7, (step) => moves.push(step)));
  await confirmAgain(page);
  pushPollControl(hub, restarted());
  await expect(page.getByTestId(PANEL.next)).toHaveText('First question');
  // A press that does nothing yet, as the talk is still on the winners, doesn't keep the presenter there.
  await settle(page);
  await page.getByTestId(PANEL.next).click();
  expect(moves).toEqual([]);

  await answer();

  await expect.poll(() => moves).toEqual([0]);
});

test('leaves a presenter who has moved since playing again where they are', async ({
  mount,
  page,
}) => {
  const { hub, api, answer } = await playAgainHeld(page);
  const moves: number[] = [];
  const toStep = (step: number) => moves.push(step);
  const component = await mount(presenter(7, toStep));
  await confirmAgain(page);
  pushPollControl(hub, restarted());
  await expect(page.getByTestId(PANEL.next)).toHaveText('First question');
  // Away and back again: the step is the same when the answer comes.
  await component.update(presenter(6, toStep));
  await component.update(presenter(7, toStep));

  await answer();

  await expect.poll(() => api.calls.map((call) => call.call)).toContain('again');
  await expect(page.getByTestId(PANEL.again)).toHaveCount(0);
  expect(moves).toEqual([]);
});

test('counts the places shared and names no third when two played', async ({ mount, page }) => {
  const { hub } = await stubs(page, view('winnersFiveShareFirst', 7));
  await mount(presenter(7));
  await expect(page.getByTestId(IDS.summary)).toHaveText('5 people share first place');
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(2)).toContainText('1. Captain Rollback');
  await expect(page.getByTestId(PANEL.panel)).toContainText('and 2 more');
  await expect(page.getByTestId(IDS.noThird)).toHaveCount(0);

  pushPollControl(hub, view('winnersSharedFirst', 7, 200));
  await expect(page.getByTestId(IDS.summary)).toContainText('Captain Rollback');
  await expect(page.getByTestId(IDS.summary)).toContainText(' win');

  pushPollControl(hub, view('winnersTwoPlayers', 7, 300, { playing: 2 }));
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId(IDS.noThird)).toHaveText(
    'Only 2 played, so there is no third place.',
  );
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
});

test('says nobody scored and offers to play again', async ({ mount, page }) => {
  await stubs(page, view('winnersNobodyScored', 4));
  await mount(presenter(4));
  await expect(page.getByTestId(IDS.summary)).toHaveText('Nobody scored this time');
  await expect(page.getByTestId(PANEL.again)).toBeVisible();
  await expect(page.getByTestId(IDS.results)).toBeVisible();
  await expect(page.getByTestId(PANEL.next)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});

for (const [name, sample, step] of [
  ['before any reveal', 'winnersRevealingNone', 4],
  ['after the last', 'winnersDoneAccuracy', 7],
] as const) {
  test(`screenshot: the panel on the winners, ${name}`, async ({ mount, page }) => {
    await stubs(page, view(sample, step));
    const component = await mount(presenter(step));
    await expect(rows(page)).toHaveCount(3);
    await expect(component).toHaveScreenshot(`quiz-panel-${sample}.png`);
  });
}
