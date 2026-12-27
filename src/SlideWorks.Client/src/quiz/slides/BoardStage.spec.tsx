import { test, expect } from '@playwright/experimental-ct-react';
import type { PollControlView } from '../../polls/types';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer } from '../../slides/SlideRenderer';
import type { QuizSlots } from '../../slides/slots';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { stubApi } from '../../test-support/stubApi';
import { deckIn, EARLY, player, slideOf, stepOf, THREE, viewOf, WIDE } from './placesSamples';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

function board(control: PollControlView, slots: QuizSlots = THREE, palette?: string) {
  return (
    <PollScreenFixture control={control}>
      <SlideRenderer
        slide={slideOf(slots)}
        deck={deckIn(palette)}
        total={5}
        step={stepOf(control)}
      />
    </PollScreenFixture>
  );
}

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('shows the top three, their moves and the biggest climb', async ({ mount, page }) => {
  await mount(board(viewOf('boardDown')));
  const rows = quizControlView('boardDown').quiz!.board!.rows;
  await expect(page.getByTestId(IDS.boardRow)).toHaveCount(3);
  await expect(page.getByTestId(IDS.boardName)).toHaveText([
    ...rows.map((row) => row.name),
    'Table 4 Steve',
  ]);
  await expect(page.getByTestId(IDS.boardPlace)).toHaveText(['1', '2', '3', '4']);
  await expect(page.getByTestId(IDS.boardPoints)).toHaveText(['1,750', '1,720', '1,710', '1,150']);
  await expect(page.getByTestId(IDS.climber)).toContainText('Table 4 Steve');
  await expect(page.getByTestId(IDS.climberMoved)).toHaveText('▲ 27');
  await expect(page.getByTestId(IDS.climber).locator('xpath=preceding-sibling::p')).toHaveText(
    'Biggest climb',
  );
  // The third row went up one, the others stayed.
  await expect(page.getByTestId(IDS.boardRow).locator('> :last-child')).toHaveText([
    '–',
    '–',
    '▲ 1',
  ]);
  await expect(page.getByTestId(IDS.people)).toHaveText(/ playing$/);
  await expect(page.getByTestId(IDS.ownPlace)).toHaveText('Your own place is on your phone');
});

test('adds the time in accuracy scoring', async ({ mount, page }) => {
  await mount(board(viewOf('boardAccuracy')));
  await expect(page.getByTestId(IDS.boardPoints)).toHaveText([
    '2,0005.0 s',
    '2,0005.6 s',
    '2,0005.8 s',
    '2,00017.0 s',
  ]);
});

test('leaves out the climb after the first question', async ({ mount, page }) => {
  await mount(board(viewOf('boardAfterFirst'), EARLY));
  await expect(page.getByTestId(IDS.boardRow)).toHaveCount(3);
  await expect(page.getByTestId(IDS.boardPoints)).toHaveText(['900', '870', '850']);
  await expect(page.getByTestId(IDS.climber)).toHaveCount(0);
  await expect(page.getByText('Biggest climb')).toHaveCount(0);
  await expect(page.getByTestId(IDS.boardRow).locator('> :last-child')).toHaveText(['', '', '']);
});

test('says nobody scored on a board with no points', async ({ mount, page }) => {
  const sent = quizControlView('boardNoClimber').quiz!.board!;
  const rows = sent.rows.map((row) => ({ ...row, points: 0, place: 1 }));
  await mount(board(viewOf('boardNoClimber', { board: { ...sent, rows } })));
  await expect(page.getByTestId(IDS.nobodyScored)).toHaveText('Nobody scored this time');
  await expect(page.getByTestId(IDS.boardRow)).toHaveCount(0);
});

const long = {
  after: 2,
  rows: [player(WIDE[0]!, 1, 20000), player(WIDE[1]!, 1, 20000, 12), player(WIDE[2]!, 3, 9, -2)],
  climber: player('สมชาย ใจดีมากที่สุด', 1000, 5, 104),
};

test('cuts a long name on one line, with level places shared', async ({ mount, page }) => {
  await mount(board(viewOf('boardUp', { scoring: 'accuracy', board: long })));
  await expect(page.getByTestId(IDS.boardPlace)).toHaveText(['1', '1', '3', '1000']);
  const fits = await page
    .getByTestId(IDS.boardPlace)
    .last()
    .evaluate((place) => place.scrollWidth <= place.clientWidth);
  expect(fits).toBe(true);
  const names = page.getByTestId(IDS.boardName);
  await expect(names).toHaveCount(4);
  const first = await names.first().evaluate((name) => ({
    cut: name.scrollWidth > name.clientWidth,
    lines: name.clientHeight / parseFloat(getComputedStyle(name).lineHeight),
  }));
  expect(first).toEqual({ cut: true, lines: 1 });
});

const two = quizControlView('boardTwoPlayers').quiz!.board!;
const zero = {
  ...two,
  rows: two.rows.map((row) => ({ ...row, points: 0, place: 1 })),
};

const SHOTS: {
  name: string;
  sample: QuizSample;
  board?: typeof long;
  early?: boolean;
  playing?: number;
  palette?: string;
}[] = [
  { name: 'speed', sample: 'boardUp' },
  { name: 'accuracy', sample: 'boardAccuracy' },
  { name: 'after-first', sample: 'boardAfterFirst', early: true },
  { name: 'two-players', sample: 'boardTwoPlayers' },
  {
    name: 'one-player',
    sample: 'boardTwoPlayers',
    board: { ...two, rows: two.rows.slice(0, 1) } as typeof long,
    playing: 1,
  },
  { name: 'nobody-scored', sample: 'boardNoClimber', board: zero as typeof long },
  { name: 'long-names', sample: 'boardUp', board: long },
  { name: 'midnight', sample: 'boardUp', palette: 'midnight' },
];

for (const { name, sample, board: given, early, playing, palette } of SHOTS) {
  test(`screenshot: the leaderboard, ${name}`, async ({ mount, page }) => {
    const control = viewOf(sample, {
      ...(given ? { board: given } : {}),
      ...(playing ? { playing } : {}),
    });
    await mount(board(control, early ? EARLY : THREE, palette));
    await expect(page.getByTestId(IDS.ownPlace)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId('slide-frame')).toHaveScreenshot(`quiz-board-${name}.png`);
  });
}
