import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { UI_LANGUAGES } from '@slideworks/core/i18n/i18n';
import { ScreenLanguage } from '../../../i18n/ScreenLanguage';
import type { PollControlView } from '../../../polls/types';
import { JoinProvider } from '../../../slides/JoinContext';
import { PollScreenFixture } from '../../../slides/PollScreenFixture';
import { SlideRenderer } from '../../../slides/SlideRenderer';
import type { Slots } from '../../../slides/slots';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../test-support/fixtures/questionStates';
import { deckPlay } from '../../../test-support/fixtures/screens';
import type { PointsResults } from '../../types';
import {
  QUESTION_SLIDE_TEST_IDS as IDS,
  questionBarTestId,
  questionRowTestId,
  questionTrackTestId,
  questionValueTestId,
} from '../testIds';
import { expectValuesClear } from '../valueRoom';
import { PointsBody } from './PointsBody';

test.use({ viewport: { width: 1920, height: 1080 } });

const live = { ...deckPlay.join, live: true };

type Shown = {
  options?: string[];
  results?: PointsResults | null;
  voting?: 'points' | 'quadratic';
  question?: string;
  view?: Partial<PollControlView>;
};

const sample = questionControlView('points');

// Rows as the server sends them: each option's average and total, and the positions, most first.
function resultsOf(values: number[], order: number[]): PointsResults {
  return {
    type: 'points',
    rows: values.map((value) => ({ average: value, total: value })),
    order,
  };
}

// The whole slide with the presenter's view behind it; `results: null` is a slide with no live data.
function pointsSlide({
  options = sample.options,
  results = sample.results as PointsResults,
  voting = 'points',
  question = sample.question,
  view = {},
}: Shown = {}) {
  const slots: Slots['points'] = { question, options, voting };
  const control =
    results === null
      ? null
      : questionControlView('points', {
          options,
          ask: { type: 'points', voting },
          results,
          ...view,
        });
  return (
    <JoinProvider deckId={deckPlay.id} join={live} owner={false}>
      <PollScreenFixture control={control}>
        <SlideRenderer
          slide={{ number: sample.slide, layout: 'points', part: null, deepDive: false, slots }}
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

const rows = (page: Page) => page.getByTestId(IDS.rows).locator('li');
const value = (page: Page, position: number) => page.getByTestId(questionValueTestId(position));

// The share of its track that each option's bar fills, in written order.
const shares = (page: Page, count: number) =>
  Promise.all(
    Array.from({ length: count }, async (_, position) => {
      const track = await page.getByTestId(questionTrackTestId(position)).boundingBox();
      const bar = await page.getByTestId(questionBarTestId(position)).boundingBox();
      return (bar?.width ?? 0) / track!.width;
    }),
  );

// The bars grow to their width over 0.6 s.
async function expectShares(page: Page, expected: number[]) {
  await expect(async () => {
    const drawn = await shares(page, expected.length);
    expected.forEach((share, position) => expect(drawn[position]).toBeCloseTo(share, 2));
  }).toPass({ timeout: 5000 });
}

test('the body mounts', async ({ mount, page }) => {
  await mount(<PointsBody slots={LAYOUT_SLOTS.points} screen={null} hidden={false} />);
  await expect(page.getByTestId(IDS.rows)).toBeVisible();
});

test('lists options by average points', async ({ mount, page }) => {
  const results = resultsOf([12.5, 41.1, 0, 34.1], [1, 3, 0, 2]);
  await mount(pointsSlide({ results }));
  await expect(rows(page)).toHaveText([
    /Faster test runs.*41$/,
    /Dark mode.*34$/,
    /Deploy in one step.*13$/,
    /New-starter guide.*0$/,
  ]);
  await expectShares(page, [0.125, 0.411, 0, 0.341]);
  await expect(page.getByTestId(IDS.note)).toHaveText('Average points per person');
});

test('gives one option the whole track when it has all the points', async ({ mount, page }) => {
  await mount(pointsSlide({ results: resultsOf([0, 0, 100, 0], [2, 0, 1, 3]) }));
  await expect(value(page, 2)).toHaveText('100');
  await expect(rows(page).first()).toContainText('New-starter guide');
  await expectShares(page, [0, 0, 1, 0]);
});

test('moves an option’s own row when the order changes', async ({ mount, page }) => {
  const component = await mount(
    pointsSlide({ results: resultsOf([40, 30, 20, 10], [0, 1, 2, 3]) }),
  );
  await expect(rows(page).first()).toContainText(sample.options[0]);
  const row = await page.getByTestId(questionRowTestId(0)).elementHandle();

  await component.update(pointsSlide({ results: resultsOf([10, 20, 30, 40], [3, 2, 1, 0]) }));

  await expect(rows(page).last()).toContainText(sample.options[0]);
  expect(await row!.evaluate((li) => li === li.parentElement?.lastElementChild)).toBe(true);
});

test('scales quadratic bars to the highest total', async ({ mount, page }) => {
  const results: PointsResults = {
    type: 'points',
    rows: [97, 10_000, 0, 5_000].map((total) => ({ average: 1, total })),
    order: [1, 3, 0, 2],
  };
  await mount(pointsSlide({ voting: 'quadratic', results }));
  await expect(rows(page)).toHaveText([
    /Faster test runs.*10,000$/,
    /Dark mode.*5,000$/,
    /Deploy in one step.*97$/,
    /New-starter guide.*0$/,
  ]);
  await expectShares(page, [0.0097, 1, 0, 0.5]);
  await expect(page.getByTestId(IDS.note)).toHaveText('Total votes');
});

test('keeps level options in written order with level bars', async ({ mount, page }) => {
  const results = resultsOf([25, 25, 25, 25], [0, 1, 2, 3]);
  await mount(pointsSlide({ voting: 'quadratic', results }));
  await expect(rows(page)).toHaveText(sample.options.map((option) => `${option}25`));
  await expectShares(page, [1, 1, 1, 1]);
});

test('keeps written order while hidden', async ({ mount, page }) => {
  const shown = resultsOf([1, 2, 3, 4], [3, 2, 1, 0]);
  const reversed = [...sample.options].reverse();
  const component = await mount(pointsSlide({ results: shown }));
  await expect(rows(page)).toContainText(reversed);

  const empty: Shown[] = [
    { results: null },
    { results: shown, view: { roomSeesCounts: false } },
    { results: shown, view: { phase: 'draft', answered: 0 } },
    { results: resultsOf([0, 0, 0, 0], [0, 1, 2, 3]), view: { answered: 0 } },
  ];
  for (const state of empty) {
    await component.update(pointsSlide(state));
    await expect(rows(page)).toHaveText(sample.options);
    await expect(page.locator('[data-testid^="question-slide-bar-"]')).toHaveCount(0);
    await expect(page.getByTestId(IDS.note)).toHaveCount(0);
    // Back to the results, so that the next state has something to take away.
    await component.update(pointsSlide({ results: shown }));
    await expect(rows(page)).toContainText(reversed);
    await expect(page.locator('[data-testid^="question-slide-bar-"]')).toHaveCount(4);
    await expect(page.getByTestId(IDS.note)).toHaveCount(1);
  }
});

// Eight different texts of exactly 60 characters.
const texts = (base: string) =>
  Array.from({ length: 8 }, (_, i) => `${i + 1} ${base.repeat(8)}`.slice(0, 60));

const HARD = {
  english: texts('make the build fast enough that nobody waits for it '),
  // Very wide letters: about three lines each at the dense sizes.
  wide: texts('WMWMWM MWMWMW '),
  japanese: texts('私たちは次に何を作るかを決める前に利用者の声をよく聞いています'),
};

// Two lines at the question's full 60 px.
const TWO_LINES =
  'Thinking about the last three months, which of these would you fix first if the choice and time were yours?';

const eight: PointsResults = {
  type: 'points',
  rows: [30, 22, 16, 12, 9, 6, 5, 0].map((average) => ({ average, total: average * 38 })),
  order: [0, 1, 2, 3, 4, 5, 6, 7],
};

// The fonts of the slide arrive after it shows, and the rows are fitted again for them.
async function settle(page: Page) {
  await expect(page.getByTestId(IDS.slide)).toContainText('answers');
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        void document.fonts.ready.then(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
      }),
  );
}

for (const [script, options] of Object.entries(HARD)) {
  test(`keeps eight options in ${script} between the question and the footer`, async ({
    mount,
    page,
  }) => {
    expect(options.map((option) => option.length)).toEqual(Array(8).fill(60));
    await mount(pointsSlide({ options, results: eight, question: TWO_LINES }));
    const question = page.getByTestId(IDS.question);
    await expect(question).toBeVisible();
    await settle(page);
    await expect(question).toHaveCSS('font-size', '60px');
    await expect(rows(page)).toHaveCount(8);

    const asked = (await question.boundingBox())!;
    const block = (await page.getByTestId(IDS.block).boundingBox())!;
    const state = (await page.getByTestId(IDS.state).boundingBox())!;
    // Two lines of 60 px at a line height of 1.12.
    expect(asked.height).toBeCloseTo(2 * 60 * 1.12, 0);
    expect(block.y).toBeGreaterThanOrEqual(asked.y + asked.height);
    expect(block.y + block.height).toBeLessThanOrEqual(state.y);
    for (let position = 0; position < 8; position++) {
      const row = (await page.getByTestId(questionRowTestId(position)).boundingBox())!;
      expect(row.y + row.height).toBeLessThanOrEqual(state.y);
    }
  });
}

const SHORT = [
  'Deploy in one step',
  'Faster test runs',
  'New-starter guide',
  'Dark mode',
  'Fewer meetings before lunch',
  'A search that finds old decisions',
  'Alerts that only wake us when it matters',
  'Time set aside to delete code',
];
const MOST_VOTES: PointsResults = {
  type: 'points',
  rows: Array(8).fill({ average: 1, total: 10_000 }),
  order: [0, 1, 2, 3, 4, 5, 6, 7],
};

for (const language of UI_LANGUAGES) {
  test(`keeps eight totals of 10,000 votes clear of the edge and the tracks in ${language}`, async ({
    mount,
    page,
  }) => {
    await mount(
      <ScreenLanguage language={language}>
        {pointsSlide({ options: SHORT, voting: 'quadratic', results: MOST_VOTES })}
      </ScreenLanguage>,
    );
    await expect(rows(page)).toHaveCount(8);
    await expectValuesClear(page, 8);
  });
}

const SCREENSHOTS: { name: string; shown: Shown }[] = [
  { name: 'points', shown: {} },
  {
    name: 'quadratic',
    shown: {
      voting: 'quadratic',
      results: {
        type: 'points',
        rows: [186, 142, 97, 41].map((total) => ({ average: total / 38, total })),
        order: [0, 1, 2, 3],
      },
    },
  },
  {
    name: 'eight-options',
    shown: {
      options: SHORT,
      results: eight,
    },
  },
];

for (const { name, shown } of SCREENSHOTS) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    const component = await mount(pointsSlide(shown));
    await expect(rows(page)).toHaveCount(shown.options?.length ?? 4);
    await settle(page);
    await expect(component).toHaveScreenshot(`points-${name}.png`);
  });
}
