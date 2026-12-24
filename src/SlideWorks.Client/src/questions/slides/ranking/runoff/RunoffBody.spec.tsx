import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PollControlView } from '../../../../polls/types';
import { JoinProvider } from '../../../../slides/JoinContext';
import { PollScreenFixture } from '../../../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../../../slides/SlideRenderer';
import type { SlideDeck } from '../../../../slides/slots';
import { LAYOUT_SLOTS } from '../../../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../../test-support/fixtures/questionStates';
import { deckPlay } from '../../../../test-support/fixtures/screens';
import type { RunoffStep } from '../../../types';
import { QUESTION_SLIDE_TEST_IDS as FRAME, questionTrackTestId } from '../../testIds';
import { RUNOFF_SLIDE_TEST_IDS as IDS, runoffColumnTestId, runoffItemTestId } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

// The design's ballots, from the samples.
const DESIGN = questionControlView('rankingWinner');

const TWO_LINES =
  'Thinking about the last three months of work, which of these would you fix first if the choice and the time were yours??';

// Eight items of 60 characters in each script.
const LONG = {
  English: [
    'Slow test runs that keep every change waiting for an hour ok',
    'Flaky deploys that have to be started again by hand at night',
    'Unclear tickets that nobody can start without a long meeting',
    'Too many meetings in the middle of the day for everyone here',
    'Old laptops that take several minutes to open the project on',
    'Reviews that sit for days before anybody looks at them anew',
    'No shared place to read why a past decision was ever made so',
    'Alerts that fire so often that the real ones are missed by us',
  ].map((text) => text.padEnd(60, '.').slice(0, 60)),
  capitals: Array.from({ length: 8 }, (_, i) =>
    `${i} WAITING FOR SLOW TEST RUNS AND FLAKY DEPLOYS EVERY WEEK`.padEnd(60, 'W').slice(0, 60),
  ),
  Japanese: Array.from({ length: 8 }, (_, i) =>
    `${i}テストの実行が遅くて毎回の変更が一時間も待たされてしまう問題を直したい`
      .repeat(2)
      .slice(0, 60),
  ),
};

// Seven counts of eight items: one goes out after each of the first six, and the last has the winner.
const SEVEN: RunoffStep[] = Array.from({ length: 7 }, (_, count) => ({
  votes: Array.from({ length: 8 }, (_, position) =>
    position < 8 - count ? (position === 0 ? 300 + 100 * count : 100) : null,
  ),
  out: count < 6 ? [7 - count] : [],
}));

function control(
  items: string[],
  counts: RunoffStep[],
  overrides: Partial<PollControlView> & { winner?: number | null; tie?: boolean } = {},
): PollControlView {
  const { winner = 0, tie = false, ...rest } = overrides;
  return {
    ...DESIGN,
    phase: 'closed',
    answered: 1000,
    options: items,
    results: {
      type: 'ranking',
      rows: items.map((_, position) => ({ average: position + 1 })),
      order: items.map((_, position) => position),
      runoff: { counts, winner, tie },
    },
    ...rest,
  };
}

function slide(view: PollControlView, question = view.question, palette = 'cobalt') {
  const deck: SlideDeck = {
    title: 'Ship smaller',
    author: 'Sam Rivera',
    parts: [],
    look: lookViewOf('talk', palette),
    deepDives: [],
  };
  return (
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner={false}>
      <PollScreenFixture control={view}>
        <SlideRenderer
          slide={
            {
              number: view.slide,
              layout: 'ranking',
              part: null,
              deepDive: false,
              slots: { ...LAYOUT_SLOTS.ranking, find: 'winner', question, items: view.options },
            } as RenderableSlide
          }
          deck={deck}
          total={6}
          step={0}
        />
      </PollScreenFixture>
    </JoinProvider>
  );
}

const DESIGN_CLOSED: PollControlView = { ...DESIGN, phase: 'closed' };

const item = (page: Page, count: number, position: number) =>
  page.getByTestId(runoffItemTestId(count, position));
const marks = (page: Page, count: number) =>
  page.getByTestId(runoffColumnTestId(count)).getByTestId(IDS.mark);

test('marks who goes out in each count and who wins', async ({ mount, page }) => {
  await mount(slide(DESIGN_CLOSED));
  await expect(page.getByTestId(IDS.heading)).toHaveText([
    'First choices',
    'Count 2',
    'Count 3',
    'Last count',
  ]);
  const items = (count: number) =>
    page.getByTestId(runoffColumnTestId(count)).getByRole('listitem');
  // Most votes first; an item already out is not drawn again.
  await expect(items(1).getByTestId(IDS.votes)).toHaveText(['13', '11', '8', '6', '0']);
  await expect(items(4).getByTestId(IDS.votes)).toHaveText(['25', '13']);
  for (const [count, position] of [
    [1, 4],
    [2, 1],
    [3, 3],
  ]) {
    await expect(marks(page, count)).toHaveText([' · out'], { useInnerText: true });
    await expect(item(page, count, position).getByTestId(IDS.mark)).toBeVisible();
    await expect(item(page, count, position)).toHaveAttribute('data-state', 'out');
  }
  await expect(item(page, 4, 2).getByTestId(IDS.mark)).toHaveText(' · wins');
  await expect(marks(page, 4)).toHaveCount(1);
  const colour = (position: number) =>
    item(page, 1, position).evaluate((element) => getComputedStyle(element).color);
  expect(await colour(4)).not.toBe(await colour(0));
  await expect(page.getByTestId(IDS.skipped)).toHaveCount(0);
});

test('shows the first count and the last three of seven', async ({ mount, page }) => {
  await mount(slide(control(LONG.English, SEVEN)));
  await expect(page.getByTestId(IDS.heading)).toHaveText([
    'First choices',
    'Count 5',
    'Count 6',
    'Last count',
  ]);
  await expect(page.getByTestId(IDS.skipped)).toHaveText('Counts 2 to 4 aren’t shown.');
  const left = async (count: number) =>
    (await page.getByTestId(runoffColumnTestId(count)).boundingBox())!.x;
  const between = (await page.getByTestId(IDS.skipped).boundingBox())!.x;
  expect(between).toBeGreaterThan(await left(1));
  expect(between).toBeLessThan(await left(5));
});

test('draws one column headed First choices for a single count', async ({ mount, page }) => {
  const counts = [{ votes: [700, 200, 100], out: [] }];
  await mount(slide(control(['Tests', 'Deploys', 'Tickets'], counts)));
  await expect(page.getByTestId(IDS.heading)).toHaveText(['First choices']);
  await expect(item(page, 1, 0).getByTestId(IDS.mark)).toHaveText(' · wins');
});

test('marks five items that go out together and writes four digits', async ({ mount, page }) => {
  const counts = [
    { votes: [1000, 800, 0, 0, 0, 0, 0, 700], out: [2, 3, 4, 5, 6] },
    { votes: [1300, 1200, null, null, null, null, null, null], out: [] },
  ];
  await mount(slide(control(LONG.English, counts, { answered: 2500 })));
  await expect(marks(page, 1)).toHaveCount(5);
  await expect(item(page, 1, 0).getByTestId(IDS.votes)).toHaveText('1,000');
  await expect(item(page, 1, 0)).toHaveAccessibleName(`${LONG.English[0]}, 1,000`);
});

test('says leads while the question is open', async ({ mount, page }) => {
  await mount(slide(DESIGN));
  await expect(item(page, 4, 2).getByTestId(IDS.mark)).toHaveText(' · leads');
  await expect(page.getByTestId(IDS.columns)).not.toContainText('wins');
});

test('says when a tie was settled', async ({ mount, page }) => {
  await mount(slide(control(LONG.English, SEVEN, { tie: true })));
  await expect(page.getByTestId(IDS.columns)).toBeVisible();
  await expect(page.getByTestId(FRAME.note)).toHaveText('A tie was settled.');
});

const EMPTY = [
  { name: 'nobody has answered', view: { ...DESIGN, answered: 0 }, hatched: false },
  { name: 'the results are hidden', view: { ...DESIGN, roomSeesCounts: false }, hatched: true },
];

for (const { name, view, hatched } of EMPTY) {
  test(`draws empty tracks in written order while ${name}`, async ({ mount, page }) => {
    await mount(slide(view));
    await expect(page.getByTestId(FRAME.rows).locator('li')).toHaveText(view.options);
    await expect(page.getByTestId(IDS.columns)).toHaveCount(0);
    const track = page.getByTestId(questionTrackTestId(0));
    if (hatched) await expect(track).toHaveAttribute('data-hatched');
    else await expect(track).not.toHaveAttribute('data-hatched');
  });
}

// Every item inside the body, the body clear of the question and the footer, no mark or number outside its item and no
// text under 20 px.
async function expectFits(page: Page) {
  // The body's height settles once the fonts have loaded and the question has been fitted in them.
  const body = () =>
    page
      .getByTestId(IDS.columns)
      .evaluate((columns) =>
        document.fonts.status === 'loaded' ? columns.parentElement!.offsetHeight : 0,
      );
  await expect.poll(body).toBe(529);
  const measured = await page.evaluate((frame) => {
    const box = (id: string) => document.querySelector(`[data-testid="${id}"]`)!;
    const rect = (element: Element) => element.getBoundingClientRect();
    const columns = box('runoff-slide');
    const outside: string[] = [];
    for (const li of columns.querySelectorAll('li')) {
      const own = rect(li);
      for (const part of li.querySelectorAll('[data-testid]')) {
        const at = rect(part);
        if (
          at.left < own.left - 1 ||
          at.right > own.right + 1 ||
          at.top < own.top - 1 ||
          at.bottom > own.bottom + 1
        )
          outside.push(`${li.dataset.testid} ${part.getAttribute('data-testid')}`);
      }
    }
    const sizes = Array.from(columns.querySelectorAll('h3, p, li span, li b'), (element) =>
      parseFloat(getComputedStyle(element).fontSize),
    );
    return {
      questionBottom: rect(box(frame.question)).bottom,
      top: rect(columns).top,
      bottom: rect(columns).bottom,
      footTop: rect(box(frame.state).parentElement!).top,
      outside,
      smallest: Math.min(...sizes),
    };
  }, FRAME);
  expect(measured.top).toBeGreaterThanOrEqual(measured.questionBottom);
  expect(measured.bottom).toBeLessThanOrEqual(measured.footTop);
  expect(measured.outside).toEqual([]);
  expect(measured.smallest).toBeGreaterThanOrEqual(20);
}

for (const [script, items] of Object.entries(LONG)) {
  test(`fits eight items of 60 characters and seven counts in ${script}`, async ({
    mount,
    page,
  }) => {
    expect(items.map((text) => text.length)).toEqual(Array(8).fill(60));
    await mount(slide(control(items, SEVEN, { tie: true }), TWO_LINES));
    await expectFits(page);
    // Cut names keep their marks and whole accessible names.
    await expect(item(page, 1, 7).getByTestId(IDS.mark)).toBeVisible();
    await expect(item(page, 1, 7)).toHaveAccessibleName(`${items[7]} · out, 100`);
    const lines = await item(page, 1, 7)
      .getByTestId(IDS.name)
      .evaluate((name) => (name as HTMLElement).offsetHeight);
    expect(lines).toBeLessThanOrEqual(46);
  });
}

test('fits five items of 60 characters at the design’s sizes', async ({ mount, page }) => {
  const items = LONG.capitals.slice(0, 5);
  const counts = [
    { votes: [400, 300, 200, 100, 0], out: [4] },
    { votes: [400, 300, 300, null, null], out: [] },
  ];
  await mount(slide(control(items, counts), TWO_LINES));
  await expectFits(page);
});

test('keeps every size when only the numbers change', async ({ mount, page }) => {
  const view = (first: number) =>
    control(LONG.English, [{ votes: [first, 1, 1, 1, 1, 1, 1, 1], out: [] }], { winner: null });
  const component = await mount(slide(view(9)));
  const sizes = () =>
    page.getByTestId(IDS.columns).evaluate((columns) =>
      Array.from(columns.querySelectorAll('li, li > span, [dir="auto"]'), (element) => {
        const { offsetWidth, offsetHeight } = element as HTMLElement;
        return [offsetWidth, offsetHeight];
      }),
    );
  const before = await sizes();
  expect(before).toHaveLength(32);
  await component.update(slide(view(1000)));
  await expect(item(page, 1, 0).getByTestId(IDS.votes)).toHaveText('1,000');
  expect(await sizes()).toEqual(before);
});

const PICTURES = [
  { name: 'the design’s ballots', view: DESIGN_CLOSED, palette: 'cobalt', file: 'runoff' },
  {
    name: 'seven counts',
    view: control(LONG.English, SEVEN, { tie: true }),
    palette: 'cobalt',
    file: 'runoff-seven-counts',
  },
  { name: 'a dark palette', view: DESIGN_CLOSED, palette: 'midnight', file: 'runoff-dark' },
];

for (const { name, view, palette, file } of PICTURES) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    const component = await mount(slide(view, view.question, palette));
    await expect(page.getByTestId(IDS.columns)).toBeVisible();
    await expect(component).toHaveScreenshot(`${file}.png`);
  });
}
