import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { UI_LANGUAGES } from '@slideworks/core/i18n/i18n';
import { ScreenLanguage } from '../../../../i18n/ScreenLanguage';
import type { PollControlView } from '../../../../polls/types';
import { JoinProvider } from '../../../../slides/JoinContext';
import { PollScreenFixture } from '../../../../slides/PollScreenFixture';
import { SlideRenderer } from '../../../../slides/SlideRenderer';
import { LAYOUT_SLOTS } from '../../../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../../test-support/fixtures/questionStates';
import { deckPlay } from '../../../../test-support/fixtures/screens';
import type { RankingResults } from '../../../types';
import {
  QUESTION_SLIDE_TEST_IDS as IDS,
  questionBarTestId,
  questionPlaceTestId,
  questionRowTestId,
  questionTrackTestId,
  questionValueTestId,
} from '../../testIds';
import { expectValuesClear } from '../../valueRoom';
import { AverageBody } from './AverageBody';

test.use({ viewport: { width: 1920, height: 1080 } });

// The design's five items and their averages, from the samples.
const SAMPLE = questionControlView('ranking');
const SAMPLE_RESULTS = SAMPLE.results as RankingResults;

const TWO_LINES =
  'Thinking about the last three months of work, which of these would you fix first if the choice and the time were yours??';

type Shown = {
  items?: string[];
  averages?: number[];
  order?: number[];
  question?: string;
  palette?: string;
  view?: Partial<PollControlView>;
};

// Positions by average, best first; level items keep their written order, as the server's do.
const byAverage = (averages: number[]) =>
  averages.map((_, position) => position).sort((a, b) => averages[a] - averages[b]);

// The whole slide with the presenter's view behind it.
function rankingSlide({
  items = SAMPLE.options,
  averages = SAMPLE_RESULTS.rows.map((row) => row.average!),
  order = byAverage(averages),
  question = SAMPLE.question,
  palette = 'cobalt',
  view = {},
}: Shown = {}) {
  const control: PollControlView = {
    ...SAMPLE,
    question,
    options: items,
    results: {
      type: 'ranking',
      rows: averages.map((average) => ({ average })),
      order,
      runoff: null,
    },
    ...view,
  };
  return (
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner={false}>
      <PollScreenFixture control={control}>
        <SlideRenderer
          slide={{
            number: SAMPLE.slide,
            layout: 'ranking',
            part: null,
            deepDive: false,
            slots: { ...LAYOUT_SLOTS.ranking, question, items },
          }}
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

const rows = (page: Page) => page.getByRole('list').getByRole('listitem');
const byId = (page: Page, ids: string[]) => ids.map((id) => page.getByTestId(id));

// The bar's width as a share of its track's.
async function barShare(page: Page, position: number) {
  const [track, bar] = await Promise.all(
    byId(page, [questionTrackTestId(position), questionBarTestId(position)]).map((part) =>
      part.evaluate((element) => (element as HTMLElement).offsetWidth),
    ),
  );
  return bar / track;
}

async function expectRow(page: Page, position: number, place: string, value: string) {
  await expect(page.getByTestId(questionPlaceTestId(position))).toHaveText(place);
  await expect(page.getByTestId(questionValueTestId(position))).toHaveText(value);
}

test('the body mounts', async ({ mount, page }) => {
  await mount(<AverageBody slots={LAYOUT_SLOTS.ranking} screen={null} hidden={false} />);
  await expect(page.getByTestId(IDS.rows)).toBeVisible();
});

test('lists items by average place', async ({ mount, page }) => {
  await mount(rankingSlide());
  // A list in the order of the averages, which is the order a screen reader hears.
  await expect(rows(page)).toContainText([
    'Flaky deploys',
    'Unclear tickets',
    'Slow test runs',
    'Too many meetings',
    'Old laptops',
  ]);
  await expectRow(page, 1, '1', 'avg 1.8');
  await expectRow(page, 2, '2', 'avg 2.4');
  await expectRow(page, 0, '3', 'avg 2.8');
  await expectRow(page, 3, '4', 'avg 2.9');
  await expectRow(page, 4, '5', 'avg 5.0');
  // (items - average) / (items - 1)
  await expect.poll(() => barShare(page, 1)).toBeCloseTo(0.8, 2);
  await expect.poll(() => barShare(page, 0)).toBeCloseTo(0.55, 2);
  await expect.poll(() => barShare(page, 4)).toBeCloseTo(0, 2);
});

test('fills the bar of an item everyone put first and keeps level items in the server’s order', async ({
  mount,
  page,
}) => {
  const items = ['Tests', 'Deploys', 'Tickets'];
  await mount(rankingSlide({ items, averages: [2.5, 1, 2.5], order: [1, 2, 0] }));
  await expect(rows(page)).toContainText(['Deploys', 'Tickets', 'Tests']);
  await expectRow(page, 1, '1', 'avg 1.0');
  await expectRow(page, 0, '3', 'avg 2.5');
  await expectRow(page, 2, '2', 'avg 2.5');
  await expect.poll(() => barShare(page, 1)).toBeCloseTo(1, 2);
  await expect.poll(() => barShare(page, 0)).toBeCloseTo(0.25, 2);
  await expect.poll(() => barShare(page, 2)).toBeCloseTo(0.25, 2);
});

test('keeps written order while hidden', async ({ mount, page }) => {
  const component = await mount(rankingSlide());
  await expect(page.getByTestId(IDS.rows).locator('[data-testid*="-bar-"]')).toHaveCount(5);

  await component.update(rankingSlide({ view: { roomSeesCounts: false } }));
  await expect(page.getByTestId(IDS.hiddenNote)).toBeVisible();
  await expect(rows(page)).toContainText(SAMPLE.options);
  for (const position of SAMPLE.options.keys()) {
    await expectRow(page, position, '', '');
    await expect(page.getByTestId(questionTrackTestId(position))).toHaveAttribute('data-hatched');
    await expect(page.getByTestId(questionBarTestId(position))).toHaveCount(0);
  }
});

test('shows empty tracks in written order until somebody answers', async ({ mount, page }) => {
  const component = await mount(rankingSlide({ view: { answered: 0 } }));
  await expect(rows(page)).toContainText(SAMPLE.options);
  await expect(page.getByTestId(questionPlaceTestId(1))).toHaveText('');
  await expect(page.getByTestId(questionValueTestId(1))).toHaveText('');
  await expect(page.getByTestId(questionTrackTestId(1))).not.toHaveAttribute('data-hatched');
  await expect(page.getByTestId(questionBarTestId(1))).toHaveCount(0);

  await component.update(rankingSlide());
  await expectRow(page, 1, '1', 'avg 1.8');
});

const row = (page: Page, position: number) => page.getByTestId(questionRowTestId(position));
const animations = (page: Page, position: number) =>
  row(page, position).evaluate((element) => element.getAnimations().length);
const topOf = (page: Page, position: number) =>
  row(page, position).evaluate((element) => element.getBoundingClientRect().top);
// Stops a row's move at this many ms and says where the row is seen there.
const seenAt = (page: Page, position: number, time: number) =>
  row(page, position).evaluate((element, at) => {
    const [move] = element.getAnimations();
    move.pause();
    move.currentTime = at;
    return element.getBoundingClientRect().top;
  }, time);

test('moves rows when the order changes', async ({ mount, page }) => {
  const items = ['Tests', 'Deploys', 'Tickets'];
  const first = rankingSlide({ items, averages: [1.2, 2, 2.8] });
  const last = rankingSlide({ items, averages: [2.8, 2, 1.2] });
  const component = await mount(first);
  await expect(rows(page)).toContainText(items);
  const top = await topOf(page, 0);
  expect(await animations(page, 0)).toBe(0);

  await component.update(last);
  await expect(rows(page)).toContainText(['Tickets', 'Deploys', 'Tests']);
  await expect.poll(() => animations(page, 0)).toBe(1);
  expect(await animations(page, 1)).toBe(0);
  expect(await seenAt(page, 0, 0)).toBeCloseTo(top, 0);
  const midway = await seenAt(page, 0, 150);
  expect(midway).toBeGreaterThan(top + 1);

  // Turned back while it is still moving: the next move starts from where the row is seen.
  await component.update(first);
  await expect(rows(page)).toContainText(items);
  expect(await seenAt(page, 0, 0)).toBeCloseTo(midway, 0);
});

// Eight different items of 60 characters, of very wide letters.
const WIDE = Array.from({ length: 8 }, (_, i) =>
  `${i + 1} ${'WWWWWWWW MMMMMMMM '.repeat(4)}`.slice(0, 60),
);

test('fits eight items of 60 wide characters between the question and the footer', async ({
  mount,
  page,
}) => {
  expect(new Set(WIDE).size).toBe(8);
  expect(WIDE.map((item) => item.length)).toEqual(Array(8).fill(60));
  await mount(
    rankingSlide({ items: WIDE, averages: [1, 2, 3, 4, 5, 5, 6, 8], question: TWO_LINES }),
  );
  await expect(page.getByTestId(IDS.block)).toBeVisible();
  // The rows are fitted again in the slide's own fonts.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const question = await box(IDS.question);
  const block = await box(IDS.block);
  const state = await box(IDS.state);
  expect(block.y).toBeGreaterThanOrEqual(question.y + question.height);
  expect(block.y + block.height).toBeLessThanOrEqual(state.y);
  await expect(rows(page)).toContainText(WIDE);
  await expect.poll(() => barShare(page, 0)).toBeCloseTo(1, 2);
  await expect.poll(() => barShare(page, 7)).toBeCloseTo(0, 2);
});

const EIGHT = [
  'Slow test runs',
  'Flaky deploys',
  'Unclear tickets',
  'Too many meetings',
  'Old laptops',
  'Reviews that wait for days',
  'Alerts nobody reads',
  'Decisions nobody wrote down',
];

// The widest average eight items can have, in every language the app has words in. Short names leave the rows at the
// dense design's size, where the numbers are largest.
for (const language of UI_LANGUAGES) {
  test(`keeps eight averages clear of the edge and the tracks in ${language}`, async ({
    mount,
    page,
  }) => {
    await mount(
      <ScreenLanguage language={language}>
        {rankingSlide({ items: EIGHT, averages: Array(8).fill(8) })}
      </ScreenLanguage>,
    );
    await expect(rows(page)).toHaveCount(8);
    await expectValuesClear(page, 8);
  });
}

// Takes the shared columns out of the page's styles, as a browser without subgrid reads them.
const withoutSubgrid = (page: Page) =>
  page.evaluate(() => {
    let removed = 0;
    for (const sheet of document.styleSheets) {
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (rule instanceof CSSSupportsRule && rule.conditionText.includes('subgrid')) {
          sheet.deleteRule(i);
          removed++;
        }
      }
    }
    return removed;
  });

test('keeps eight ranked items between the question and the footer without subgrid', async ({
  mount,
  page,
}) => {
  await mount(rankingSlide({ items: EIGHT, averages: [1, 2, 3, 4, 5, 6, 7, 8] }));
  await expect(rows(page)).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await withoutSubgrid(page)).toBeGreaterThan(0);
  await expect(page.getByTestId(IDS.block)).not.toHaveCSS('display', 'grid');
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const question = await box(IDS.question);
  const block = await box(IDS.block);
  const state = await box(IDS.state);
  expect(block.y).toBeGreaterThanOrEqual(question.y + question.height);
  expect(block.y + block.height).toBeLessThanOrEqual(state.y);
  await expectValuesClear(page, 8);
});

const SCREENSHOTS = [
  { name: 'five-items', shown: {} },
  {
    name: 'eight-items',
    shown: { items: EIGHT, averages: [3.1, 2.2, 2.9, 4.6, 7.4, 4.6, 5.8, 5.4] },
  },
  { name: 'hidden', shown: { view: { roomSeesCounts: false } } },
];

for (const { name, shown } of SCREENSHOTS) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    const component = await mount(rankingSlide(shown));
    await expect(rows(page)).toHaveCount(shown.items?.length ?? 5);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(component).toHaveScreenshot(`ranking-average-${name}.png`);
  });
}
