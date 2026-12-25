import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { pushPollControl, stubPollControlApi } from '../../test-support/stubPollControlApi';
import { PollControlFixture } from '../../polls/presenter/PollControlFixture';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { POLL_PANEL_TEST_IDS as IDS, pollPanelHistoryRoundTestId } from '../../polls/testIds';
import type { PollControlView } from '../../polls/types';

// The presenter window's panel on a question (SW-10, C9). A poll's panel has its own spec, PollPanel.spec.tsx.

const DECK = 'deck-1';
// 80 characters, a statement's limit.
const LONG = 'We can ship a small change to every customer on a Friday without asking anybody!';

const panel = (control: PollControlView) => (
  <PollControlFixture deckId={DECK} control={control}>
    <PollPanel deckId={DECK} />
  </PollControlFixture>
);

const live = (slide: number) => (
  <PollControlLive deckId={DECK} slide={slide}>
    <PollPanel deckId={DECK} />
  </PollControlLive>
);

// The scales sample before it has been opened.
const draft = () =>
  questionControlView('scales', {
    slide: 2,
    phase: 'draft',
    round: null,
    answered: 0,
    results: {
      type: 'scales',
      rows: questionControlView('scales').options.map(() => ({ average: null, counts: [] })),
    },
  });

const hidden = (sample: 'points' | 'scales' = 'points') => {
  const view = questionControlView(sample);
  return {
    ...view,
    settings: { ...view.settings, results: 'afterClose' as const },
    roomSeesCounts: false,
  };
};

async function expectLine(page: Page, settings: string, summary: string) {
  await expect(page.getByTestId(IDS.settings)).toHaveText(settings);
  await expect(page.getByTestId(IDS.summary)).toHaveText(summary);
  await expect(page.getByTestId(IDS.bars)).toHaveCount(0);
}

test('runs a question from draft to a new round', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const poll = pollControlView('draft', { slide: 3 });
  const api = await stubPollControlApi(page, DECK, { polls: [draft(), poll] });
  const view = await mount(live(2));
  const root = page.getByTestId(IDS.panel);

  await expect(page.getByTestId(IDS.state)).toHaveText('Draft');
  await expect(root).toHaveAccessibleName('Question: How true is this of our team today?');
  await expect(root.getByRole('heading')).toHaveText('Question');
  await expect(page.getByTestId(IDS.settings)).toHaveText('1 to 5 · Live');
  await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
  await expect(page.getByTestId(IDS.bars)).toHaveCount(0);
  await expect(page.getByTestId(IDS.keys)).toHaveText(
    'Keys: P open or close, R reveal, A show the answer',
  );

  await expect(page.getByTestId(IDS.open)).toHaveText('Open question');
  await expect(page.getByTestId(IDS.open)).toHaveAccessibleName(
    'Open question: How true is this of our team today?',
  );
  await page.getByTestId(IDS.open).click();
  await expect(page.getByTestId(IDS.close)).toHaveText('Close question');
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);

  // Answers arrive.
  pushPollControl(hub, { ...api.poll(2)!, ...answers(), seq: 1000 });
  await expect(page.getByTestId(IDS.answered)).toHaveText('38 answers');
  await expect(page.getByTestId(IDS.summary)).toHaveText(
    'Lowest: We talk about what went wrong, 2.8',
  );

  api.setPoll({ ...api.poll(2)!, ...answers(), seq: 1001 });
  await page.keyboard.press('p');
  await expect(page.getByTestId(IDS.state)).toHaveText('Closed');
  await expect(page.getByTestId(IDS.newRound)).toHaveText('New round');
  await expect(page.getByTestId(IDS.summary)).toBeVisible();

  await page.getByTestId(IDS.newRound).click();
  await expect(page.getByTestId(IDS.round)).toHaveText('round 2');
  await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
  await expect(page.getByTestId(pollPanelHistoryRoundTestId(1))).toContainText('38 answers');

  // The poll on the next slide keeps its own words, a refusal's included.
  await view.update(live(3));
  await expect(root.getByRole('heading')).toHaveText('Poll');
  await expect(page.getByTestId(IDS.open)).toHaveText('Open poll');
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
  await expect(page.getByTestId(IDS.bars)).toBeVisible();
  await page.getByTestId(IDS.open).click();
  await expect(page.getByTestId(IDS.error)).toHaveText(
    'A poll on another slide is still open. Close it first, then open this one.',
  );
});

// What the scales sample adds once people have answered.
function answers() {
  const { answered, results } = questionControlView('scales');
  return { answered, results };
}

test('says question when a call on a question is refused', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollControlApi(page, DECK, {
    polls: [draft()],
    routes: { open: { status: 409, json: { error: 'not_live' } } },
  });
  await mount(live(2));

  await page.getByTestId(IDS.open).click();

  await expect(page.getByTestId(IDS.error)).toHaveText(
    "The deck isn't live, so the question can't open. Go live first, then open it.",
  );
});

test('has no line outside a live session', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const sample = questionControlView('scales', { slide: 2 });
  const api = await stubPollControlApi(page, DECK, { polls: [sample], live: false });
  await mount(live(2));

  await expect(page.getByTestId(IDS.state)).toHaveText('Draft');
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
  expect(api.poll(2)!.counts).toEqual([]);
  expect(api.poll(2)!.results).toMatchObject({ rows: [{ counts: [0, 0, 0, 0, 0] }, {}, {}, {}] });
});

test('sums up each type in one line', async ({ mount, page }) => {
  const view = await mount(panel(questionControlView('scales')));
  await expectLine(page, '1 to 5 · Live', 'Lowest: We talk about what went wrong, 2.8');

  await view.update(panel(questionControlView('ranking')));
  await expectLine(page, 'Rank all 5 · Live', 'First: Flaky deploys, then Unclear tickets');

  await view.update(panel(questionControlView('rankingWinner')));
  await expectLine(page, 'Find one winner · Live', 'Winner so far: Unclear tickets');
  await view.update(panel(questionControlView('rankingWinner', { phase: 'closed' })));
  await expectLine(page, 'Find one winner · Live', 'Winner: Unclear tickets');

  await view.update(panel(questionControlView('points')));
  await expectLine(page, '100 points · Live', 'Most points: Deploy in one step, 41');
  await view.update(
    panel(questionControlView('points', { ask: { type: 'points', voting: 'quadratic' } })),
  );
  await expectLine(page, 'Quadratic voting · Live', 'Most votes: Deploy in one step, 1560');

  // A long statement is cut, keeps its average in view and has all of itself as its title.
  await page.setViewportSize({ width: 360, height: 640 });
  const scales = questionControlView('scales', { answered: 1 });
  scales.options[1] = LONG;
  await view.update(panel(scales));
  await expect(page.getByTestId(IDS.answered)).toHaveText('1 answer');
  const statement = page.getByTestId(IDS.summary).getByTitle(LONG);
  await expect(statement).toHaveCSS('text-overflow', 'ellipsis');
  expect(await statement.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  const box = (await page.getByTestId(IDS.panel).boundingBox())!;
  const average = (await page.getByTestId(IDS.summary).getByText(', 2.8').boundingBox())!;
  expect(average.x + average.width).toBeLessThanOrEqual(box.x + box.width);

  // A long text gives way before a short one does, whichever comes first.
  await page.setViewportSize({ width: 450, height: 640 });
  const item = LONG.slice(0, 60);
  for (const [first, then] of [
    ['Flaky deploys', item],
    [item, 'Flaky deploys'],
  ]) {
    const ranking = questionControlView('ranking');
    ranking.options[1] = first;
    ranking.options[2] = then;
    await view.update(panel(ranking));
    await expect(page.getByTestId(IDS.summary)).toHaveText(`First: ${first}, then ${then}`);
    const cut = (text: string) =>
      page
        .getByTestId(IDS.summary)
        .getByTitle(text)
        .evaluate((e) => e.scrollWidth > e.clientWidth);
    expect(await cut('Flaky deploys')).toBe(false);
    expect(await cut(item)).toBe(true);
  }

  // Nobody has answered: no line at all.
  await view.update(panel(draft()));
  await expect(page.getByTestId(IDS.state)).toHaveText('Draft');
  await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
});

test('says what the room sees while results are hidden', async ({ mount, page }) => {
  const view = await mount(panel(hidden()));
  const room = page.getByTestId(IDS.room);

  await expect(room).toHaveText('Hidden from the room until the question closes.');
  await expect(page.getByTestId(IDS.settings)).toHaveText('100 points · After close');
  // The presenter reads the results all the same.
  await expect(page.getByTestId(IDS.summary)).toHaveText('Most points: Deploy in one step, 41');
  await expect(page.getByTestId(IDS.reveal)).toHaveText('Reveal results');

  await view.update(panel({ ...hidden(), revealed: true, roomSeesCounts: true }));
  await expect(room).toHaveText('Revealed: the room sees these results.');
  await expect(page.getByTestId(IDS.reveal)).toHaveCount(0);

  await view.update(panel({ ...hidden(), phase: 'closed', roomSeesCounts: true }));
  await expect(room).toHaveText('The room sees the final result.');
});

test('screenshot: the panel for scales, run-off and points', async ({ mount, page }) => {
  await page.setViewportSize({ width: 820, height: 420 });
  const framed = (control: PollControlView) => (
    <div style={{ background: '#0b1020', color: '#f1f5f9', padding: 12, width: 796 }}>
      {panel(control)}
    </div>
  );
  const view = await mount(framed(questionControlView('scales')));
  await expect(page.getByTestId(IDS.summary)).toBeVisible();
  await expect(view).toHaveScreenshot('question-panel-scales.png');

  await view.update(framed(questionControlView('rankingWinner', { phase: 'closed' })));
  await expect(page.getByTestId(IDS.state)).toHaveText('Closed');
  await expect(view).toHaveScreenshot('question-panel-runoff.png');

  await view.update(framed(hidden()));
  await expect(page.getByTestId(IDS.reveal)).toBeVisible();
  await expect(view).toHaveScreenshot('question-panel-points.png');
});
