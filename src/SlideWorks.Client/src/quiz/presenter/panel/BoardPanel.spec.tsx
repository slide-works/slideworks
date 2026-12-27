import { test, expect } from '@playwright/experimental-ct-react';
import { PollControlLive } from '../../../polls/presenter/PollControlLive';
import { PollPanel } from '../../../polls/presenter/PollPanel';
import { pushPollControl } from '../../../test-support/stubPollControlApi';
import { QuizShowProvider } from '../QuizShow';
import { DECK, QUIZ, SLIDES, stubs, view } from '../standingsSpec.helpers';
import { QUIZ_PANEL_TEST_IDS as PANEL } from '../testIds';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// The panel on a leaderboard, under the real control provider.
function presenter(width = 380) {
  return (
    <div style={{ width, background: '#0b1220', color: '#f1f5f9', padding: 12 }}>
      <PollControlLive deckId={DECK} slide={QUIZ}>
        <QuizShowProvider slides={SLIDES} slide={QUIZ} step={2} toStep={() => undefined}>
          <PollPanel deckId={DECK} />
        </QuizShowProvider>
      </PollControlLive>
    </div>
  );
}

test('sums up who leads', async ({ mount, page }) => {
  const up = view('boardUp', 2);
  const { hub } = await stubs(page, up);
  const component = await mount(presenter());
  const summary = page.getByTestId(IDS.summary);
  await expect(summary).toHaveText('Captain Rollback leads by 30 points.');
  await expect(component).toContainText('One question left, worth up to 1,000.');
  await expect(page.getByTestId(IDS.note)).toHaveText(
    'The room sees the top three and the biggest climb.',
  );
  await expect(page.getByTestId(PANEL.next)).toHaveText('Next question');

  const [first, second] = up.quiz!.board!.rows;
  const level = { ...up.quiz!.board!, rows: [first, { ...second, points: first.points }] };
  pushPollControl(hub, view('boardUp', 2, 200, { board: level, lead: 0 }));
  await expect(summary).toHaveText(`Captain Rollback and ${second.name} are level on points.`);

  const three = {
    ...up.quiz!.board!,
    rows: up.quiz!.board!.rows.map((row) => ({ ...row, points: first.points })),
  };
  pushPollControl(hub, view('boardUp', 2, 250, { board: three, lead: 0 }));
  await expect(summary).toHaveText('Several people are level on points.');
  pushPollControl(hub, view('boardUp', 2, 260, { board: three, lead: 0, playing: 3 }));
  await expect(summary).toHaveText('3 people are level on points.');

  pushPollControl(hub, view('boardTwoPlayers', 2, 300));
  await expect(summary).toContainText('leads by 10 points.');
  await expect(page.getByTestId(IDS.note)).toHaveText('The room sees the top three.');

  const none = { ...level, rows: level.rows.map((row) => ({ ...row, points: 0 })), climber: null };
  pushPollControl(hub, view('boardUp', 2, 400, { board: none, lead: 0, of: 5 }));
  await expect(summary).toHaveText('Nobody scored this time.');
  await expect(component).toContainText('3 questions left, worth up to 1,000 each.');
  await expect(page.getByTestId(IDS.note)).toHaveCount(0);
});

test('keeps a wide name of 20 characters inside a narrow panel', async ({ mount, page }) => {
  const up = view('boardUp', 2);
  const [first, ...rest] = up.quiz!.board!.rows;
  const name = 'W'.repeat(20);
  await stubs(
    page,
    view('boardUp', 2, 100, { board: { ...up.quiz!.board!, rows: [{ ...first, name }, ...rest] } }),
  );
  await mount(presenter(260));
  await expect(page.getByTestId(IDS.summary)).toContainText(name);
  const panel = page.getByTestId(PANEL.panel);
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('screenshot: the panel on a leaderboard', async ({ mount, page }) => {
  await stubs(page, view('boardUp', 2));
  const component = await mount(presenter());
  await expect(page.getByTestId(IDS.summary)).toBeVisible();
  await expect(component).toHaveScreenshot('quiz-panel-board.png');
});
