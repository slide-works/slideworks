import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PollControlView } from '../../polls/types';
import { JoinProvider } from '../../slides/JoinContext';
import { pollSlidePercentTestId, POLL_SLIDE_TEST_IDS } from '../../polls/testIds';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { deckPlay } from '../../test-support/fixtures/screens';
import type { QuestionResults } from '../types';
import { RUNOFF_SLIDE_TEST_IDS as RUNOFF } from './ranking/runoff/testIds';
import { SCALES_SLIDE_TEST_IDS as SCALES } from './scales/testIds';
import { QUESTION_SLIDE_TEST_IDS as IDS, questionValueTestId } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

// The slide as the deck has it now, and the presenter's view as it was last read, closed with its results showing.
function shown(layout: string, slots: object, view: PollControlView) {
  return (
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner={false}>
      <PollScreenFixture control={view}>
        <SlideRenderer
          slide={
            { number: view.slide, layout, part: null, deepDive: false, slots } as RenderableSlide
          }
          deck={{
            title: 'Ship smaller',
            author: 'Sam Rivera',
            parts: [],
            deepDives: [],
            look: lookViewOf('talk', 'cobalt'),
          }}
          total={6}
          step={0}
        />
      </PollScreenFixture>
    </JoinProvider>
  );
}

const closed = { phase: 'closed' as const, roomSeesCounts: true };

// Every text in written order with no number and no note: nothing of the old results.
async function expectEmpty(page: Page, texts: string[]) {
  await expect(page.getByTestId(IDS.rows).locator('li')).toHaveText(texts);
  for (let position = 0; position < texts.length; position++)
    await expect(page.getByTestId(questionValueTestId(position))).toBeEmpty();
  await expect(page.getByTestId(IDS.note)).toHaveCount(0);
  await expect(page.getByTestId(SCALES.drawing)).toHaveCount(0);
  await expect(page.getByTestId(RUNOFF.columns)).toHaveCount(0);
}

const scales = questionControlView('scales', closed);
const scalesSlots = {
  question: scales.question,
  statements: scales.options,
  min: 1,
  max: 5,
};
const SCALES_EDITS = {
  'a statement added': { statements: [...scales.options, 'We say no'] },
  'a statement removed': { statements: scales.options.slice(1) },
  'a higher top score': { max: 7 },
  'a lower bottom score': { min: 0 },
};

for (const [name, edit] of Object.entries(SCALES_EDITS)) {
  test(`draws empty rows on a scales slide with ${name}`, async ({ mount, page }) => {
    const component = await mount(shown('scales', scalesSlots, scales));
    await expect(page.getByTestId(SCALES.curve)).toHaveCount(4);

    const slots = { ...scalesSlots, ...edit };
    await component.update(shown('scales', slots, scales));
    await expectEmpty(page, slots.statements);
  });
}

// A round that looks for a winner and settled a tie, so both the columns and the footer's note show its results.
const winner = questionControlView('rankingWinner', closed);
const winnerResults = winner.results as Extract<QuestionResults, { type: 'ranking' }>;
const tied: PollControlView = {
  ...winner,
  results: { ...winnerResults, runoff: { ...winnerResults.runoff!, tie: true } },
};
const rankingSlots = { question: winner.question, items: winner.options, find: 'winner' };
const RANKING_EDITS = {
  'an item added': { items: [...winner.options, 'Old docs'] },
  'an item removed': { items: winner.options.slice(1) },
  'the order asked for instead of a winner': { find: 'order' },
};

for (const [name, edit] of Object.entries(RANKING_EDITS)) {
  test(`draws empty rows on a ranking slide with ${name}`, async ({ mount, page }) => {
    const component = await mount(shown('ranking', rankingSlots, tied));
    await expect(page.getByTestId(RUNOFF.columns)).toBeVisible();
    await expect(page.getByTestId(IDS.note)).toHaveText('A tie was settled.');

    const slots = { ...rankingSlots, ...edit };
    await component.update(shown('ranking', slots, tied));
    await expectEmpty(page, slots.items);
  });
}

const points = questionControlView('points', closed);
const pointsSlots = { question: points.question, options: points.options };
const POINTS_EDITS = {
  'an option added': { options: [...points.options, 'Old docs'] },
  'an option removed': { options: points.options.slice(1) },
  'quadratic voting': { voting: 'quadratic' },
};

for (const [name, edit] of Object.entries(POINTS_EDITS)) {
  test(`draws empty rows on a points slide with ${name}`, async ({ mount, page }) => {
    const component = await mount(shown('points', pointsSlots, points));
    await expect(page.getByTestId(IDS.note)).toHaveText('Average points per person');

    const slots = { ...pointsSlots, ...edit };
    await component.update(shown('points', slots, points));
    await expectEmpty(page, slots.options);
  });
}

// A list of the results that doesn't have one entry per text, though the rows do.
const scalesResults = scales.results as Extract<QuestionResults, { type: 'scales' }>;
const pointsResults = points.results as Extract<QuestionResults, { type: 'points' }>;
const SHORT_LISTS: [string, string, object, PollControlView, string[]][] = [
  [
    'counts of a scales row',
    'scales',
    scalesSlots,
    {
      ...scales,
      results: {
        ...scalesResults,
        rows: scalesResults.rows.map((row) => ({ ...row, counts: row.counts.slice(1) })),
      },
    },
    scales.options,
  ],
  [
    'order of a ranking',
    'ranking',
    rankingSlots,
    { ...tied, results: { ...winnerResults, order: winnerResults.order.slice(1) } },
    winner.options,
  ],
  [
    'votes of a run-off count',
    'ranking',
    rankingSlots,
    {
      ...tied,
      results: {
        ...winnerResults,
        runoff: { winner: 0, tie: true, counts: [{ votes: [1, 2], out: [] }] },
      },
    },
    winner.options,
  ],
  [
    'order of the points',
    'points',
    pointsSlots,
    { ...points, results: { ...pointsResults, order: pointsResults.order.slice(1) } },
    points.options,
  ],
];

for (const [name, layout, slots, view, texts] of SHORT_LISTS) {
  test(`leaves out results with short ${name}`, async ({ mount, page }) => {
    await mount(shown(layout, slots, view));
    await expectEmpty(page, texts);
  });
}

test('keeps a poll as it is when an option is added', async ({ mount, page }) => {
  const view = pollControlView('closed');
  const slots = { question: view.question, options: view.options };
  const component = await mount(shown('poll', slots, view));
  const first = page.getByTestId(pollSlidePercentTestId(0));
  await expect(first).not.toBeEmpty();
  const before = await first.textContent();

  await component.update(shown('poll', { ...slots, options: [...view.options, 'Other'] }, view));
  await expect(page.getByTestId(POLL_SLIDE_TEST_IDS.rows).locator('li')).toHaveCount(
    view.options.length + 1,
  );
  await expect(first).toHaveText(before!);
});
