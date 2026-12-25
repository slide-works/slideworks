import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { LookView } from '../../api/types';
import { lookStyle } from '../../look/lookStyle';
import type { PollControlView } from '../../polls/types';
import { JoinProvider } from '../../slides/JoinContext';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { SlideDeck, Slots } from '../../slides/slots';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf, uploadedLook } from '../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { deckPlay } from '../../test-support/fixtures/screens';
import { CurveStory, RankedStory } from './ResultRows.helpers';
import {
  QUESTION_SLIDE_TEST_IDS as IDS,
  questionBarTestId,
  questionRowTestId,
  questionTrackTestId,
  questionValueTestId,
} from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const notLive = { ...deckPlay.join, live: false };
const live = { ...deckPlay.join, live: true };

const deckIn: Omit<SlideDeck, 'look'> = {
  title: 'Ship smaller',
  author: 'Sam Rivera',
  parts: [],
  deepDives: [],
};

function questionSlide<L extends 'scales' | 'ranking' | 'points'>({
  layout,
  slots = LAYOUT_SLOTS[layout],
  control = null,
  join = notLive,
  palette = 'cobalt',
  look = lookViewOf('talk', palette),
}: {
  layout: L;
  slots?: Slots[L];
  control?: PollControlView | null;
  join?: typeof live;
  palette?: string;
  look?: LookView;
}) {
  return (
    <JoinProvider deckId={deckPlay.id} join={join} owner={false}>
      <PollScreenFixture control={control}>
        <SlideRenderer
          slide={
            {
              number: control?.slide ?? 2,
              layout,
              part: null,
              deepDive: false,
              slots,
            } as RenderableSlide
          }
          deck={{ ...deckIn, look }}
          total={6}
          step={0}
        />
      </PollScreenFixture>
    </JoinProvider>
  );
}

// Eight rows under a 120-character question.
const FULLEST = {
  question:
    'Thinking about the last three months of work, which of these would you fix first if the choice and the time were yours??',
  options: [
    'Slow test runs that keep every change waiting for an hour',
    'Flaky deploys that have to be started again by hand at night',
    'Unclear tickets that nobody can start without a long meeting',
    'Too many meetings in the middle of the day for everyone',
    'Old laptops that take several minutes to open the project',
    'Reviews that sit for days before anybody looks at them',
    'No shared place to read why a past decision was made',
    'Alerts that fire so often that the real ones are missed',
  ],
};

async function expectEmpty(page: Page, rows: number) {
  for (let position = 0; position < rows; position++) {
    await expect(page.getByTestId(questionTrackTestId(position))).toBeVisible();
    await expect(page.getByTestId(questionBarTestId(position))).toHaveCount(0);
    await expect(page.getByTestId(questionValueTestId(position))).toBeEmpty();
  }
}

test('shows the question, its kicker and empty tracks with no live data', async ({
  mount,
  page,
}) => {
  await mount(questionSlide({ layout: 'scales' }));
  const { question, statements } = LAYOUT_SLOTS.scales;
  await expect(page.getByTestId(IDS.question)).toHaveText(question);
  await expect(page.getByTestId(IDS.kicker)).toHaveText('Scales · 1 to 5');
  await expect(page.getByTestId(IDS.rows).locator('li')).toHaveText(statements);
  await expectEmpty(page, statements.length);
  await expect(page.getByTestId(questionTrackTestId(0))).not.toHaveAttribute('data-hatched');
  for (const id of [IDS.state, IDS.answered, IDS.hiddenNote, IDS.note, IDS.round, IDS.join])
    await expect(page.getByTestId(id)).toHaveCount(0);
});

const KICKERS = [
  { name: 'a ranking', layout: 'ranking', slots: {}, kicker: 'Ranking' },
  {
    name: 'a run-off',
    layout: 'ranking',
    slots: { find: 'winner' },
    kicker: 'Ranking · Find one winner',
  },
  { name: '100 points', layout: 'points', slots: {}, kicker: '100 points' },
  {
    name: 'quadratic voting',
    layout: 'points',
    slots: { voting: 'quadratic' },
    kicker: 'Quadratic voting',
  },
] as const;

for (const { name, layout, slots, kicker } of KICKERS) {
  test(`takes the kicker of ${name} from the slots`, async ({ mount, page }) => {
    await mount(questionSlide({ layout, slots: { ...LAYOUT_SLOTS[layout], ...slots } }));
    await expect(page.getByTestId(IDS.kicker)).toHaveText(kicker);
  });
}

// The slide's own .sw-body rule sets 46 px, and the order the stylesheets load in differs between builds.
test('keeps the design’s gap under the question whatever loads last', async ({ mount, page }) => {
  await mount(questionSlide({ layout: 'scales' }));
  await page.addStyleTag({ content: '.sw-body { margin-top: 46px; }' });
  await expect(page.locator('.sw-body')).toHaveCSS('margin-top', '34px');
});

test('keeps written order and shows no number while results are hidden', async ({
  mount,
  page,
}) => {
  const control = questionControlView('ranking', { roomSeesCounts: false });
  const { options } = control;
  await mount(
    questionSlide({ layout: 'ranking', slots: { question: 'Q', items: options }, control }),
  );
  await expect(page.getByTestId(IDS.hiddenNote)).toHaveText(
    'Results show when the question closes',
  );
  await expect(page.getByTestId(IDS.rows).locator('li')).toHaveText(options);
  await expectEmpty(page, options.length);
  for (let position = 0; position < options.length; position++)
    await expect(page.getByTestId(questionTrackTestId(position))).toHaveAttribute('data-hatched');
});

test('shows the state, the answers and the round', async ({ mount, page }) => {
  const control = questionControlView('points');
  const slots = { ...LAYOUT_SLOTS.points, options: control.options };
  const component = await mount(questionSlide({ layout: 'points', slots, control, join: live }));
  await expect(page.getByTestId(IDS.join)).toContainText(deckPlay.join.codeLabel);
  await expect(page.getByTestId(IDS.state)).toHaveText('Open');
  await expect(page.getByTestId(IDS.answered)).toHaveText('38 answers');
  await expect(page.getByTestId(IDS.note)).toHaveText('Average points per person');
  await expect(page.getByTestId(IDS.round)).toHaveCount(0);

  await component.update(
    questionSlide({
      layout: 'points',
      slots,
      control: { ...control, phase: 'closed', number: 2 },
      join: live,
    }),
  );
  await expect(page.getByTestId(IDS.state)).toHaveText('Closed');
  await expect(page.getByTestId(IDS.round)).toHaveText('Round 2');

  await component.update(
    questionSlide({
      layout: 'points',
      slots,
      control: { ...control, phase: 'draft', answered: 0 },
      join: live,
    }),
  );
  await expect(page.getByTestId(IDS.state)).toHaveText('Not open yet');
  await expect(page.getByTestId(IDS.answered)).toHaveCount(0);
  await expect(page.getByTestId(IDS.note)).toHaveCount(0);
});

test('says the numbers are totals in quadratic voting', async ({ mount, page }) => {
  const control = questionControlView('points', {
    ask: { type: 'points', voting: 'quadratic' },
  });
  const slots = { ...LAYOUT_SLOTS.points, options: control.options, voting: 'quadratic' as const };
  await mount(questionSlide({ layout: 'points', slots, control }));
  await expect(page.getByTestId(IDS.note)).toHaveText('Total votes');
});

test('says a run-off tie was settled, only while the room sees the results', async ({
  mount,
  page,
}) => {
  const control = questionControlView('rankingWinner', { roomSeesCounts: true });
  if (control.results?.type !== 'ranking') throw new Error('not a ranking sample');
  const results = { ...control.results, runoff: { counts: [], winner: 0, tie: true } };
  const slots = { ...LAYOUT_SLOTS.ranking, items: control.options, find: 'winner' as const };
  const component = await mount(
    questionSlide({ layout: 'ranking', slots, control: { ...control, results } }),
  );
  await expect(page.getByTestId(IDS.note)).toHaveText('A tie was settled.');

  await component.update(
    questionSlide({
      layout: 'ranking',
      slots,
      control: { ...control, results, roomSeesCounts: false },
    }),
  );
  await expect(page.getByTestId(IDS.hiddenNote)).toBeVisible();
  await expect(page.getByTestId(IDS.note)).toHaveCount(0);
});

for (const palette of ['cobalt', 'midnight']) {
  test(`fits eight rows under a 120-character question in ${palette}`, async ({ mount, page }) => {
    expect(FULLEST.question).toHaveLength(120);
    const control = questionControlView('points', { number: 2, roomSeesCounts: false });
    await mount(questionSlide({ layout: 'points', slots: FULLEST, control, join: live, palette }));
    await expect(page.getByTestId(IDS.rows).locator('li')).toHaveCount(8);
    const box = (id: string) => page.getByTestId(id).boundingBox();
    const question = (await box(IDS.question))!;
    const rows = (await box(IDS.rows))!;
    const state = (await box(IDS.state))!;
    expect(rows.y).toBeGreaterThanOrEqual(question.y + question.height);
    expect(rows.y + rows.height).toBeLessThanOrEqual(state.y);
    expect(state.y + state.height).toBeLessThanOrEqual(996);
  });
}

// Texts of exactly `length` characters, each different, in the three scripts that wrap the worst.
const ENGLISH =
  'we hear from the people who use what we build before we choose what comes next and why';
const JAPANESE =
  '私たちは次に何を作るかを決める前に利用者の声をよく聞いてその理由をチーム全体で共有しています';
const texts = (script: 'english' | 'capitals' | 'japanese', count: number, length: number) =>
  Array.from({ length: count }, (_, i) => {
    const base = script === 'japanese' ? JAPANESE.repeat(3) : ENGLISH.repeat(2);
    const text = `${i + 1} ${base}`.slice(0, length);
    return script === 'capitals' ? text.toUpperCase() : text;
  });

// The block under the question and over the footer, and the text no smaller than 20 px.
async function expectFits(page: Page) {
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  await expect(async () => {
    const question = await box(IDS.question);
    const block = await box(IDS.block);
    const state = await box(IDS.state);
    expect(block.y).toBeGreaterThanOrEqual(question.y + question.height);
    expect(block.y + block.height).toBeLessThanOrEqual(state.y);
  }).toPass({ timeout: 5000 });
  const size = await page
    .getByTestId(IDS.rows)
    .locator('[dir="auto"]')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(20);
}

const CASES = [
  { layout: 'scales', count: 4, length: 80 },
  { layout: 'scales', count: 5, length: 80 },
  { layout: 'scales', count: 8, length: 80 },
  { layout: 'ranking', count: 5, length: 60 },
  { layout: 'ranking', count: 8, length: 60 },
] as const;

function longSlide(
  layout: 'scales' | 'ranking',
  items: string[],
  control = questionControlView(layout, { roomSeesCounts: false }),
) {
  const slots =
    layout === 'scales'
      ? { ...LAYOUT_SLOTS.scales, question: FULLEST.question, statements: items }
      : { question: FULLEST.question, items };
  return questionSlide({ layout, slots, control, join: live });
}

for (const { layout, count, length } of CASES) {
  for (const script of ['english', 'capitals', 'japanese'] as const) {
    test(`fits ${count} ${layout} texts of ${length} characters in ${script}`, async ({
      mount,
      page,
    }) => {
      const items = texts(script, count, length);
      expect(new Set(items.map((text) => text.length))).toEqual(new Set([length]));
      await mount(longSlide(layout, items));
      await expect(page.getByTestId(IDS.rows).locator('li')).toHaveCount(count);
      await expectFits(page);
    });
  }
}

const step = (page: Page) => page.getByTestId(IDS.block).getAttribute('data-step');

// The rows are fitted when they are drawn, again in that frame once the question above has shrunk to its lines, and
// again when a font arrives. A test that reads a size waits for all three.
const settled = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    // An observer is called after a frame's callbacks, so it has been by the second one.
    for (let n = 0; n < 2; n++) await new Promise((resolve) => requestAnimationFrame(resolve));
  });

for (const { layout, count, length } of CASES) {
  test(`takes the live sizes for ${count} ${layout} texts before there is live data`, async ({
    mount,
    page,
  }) => {
    const items = texts('english', count, length);
    const slots =
      layout === 'scales'
        ? { ...LAYOUT_SLOTS.scales, question: FULLEST.question, statements: items }
        : { question: FULLEST.question, items };
    const component = await mount(questionSlide({ layout, slots, join: live }));
    await expect(page.getByTestId(IDS.question)).toBeVisible();
    await expect(page.getByTestId(IDS.state)).toHaveCount(0);
    await settled(page);
    const before = await step(page);

    await component.update(longSlide(layout, items));
    await expectFits(page);
    expect(await step(page)).toBe(before);
  });
}

// A wide face in the template's name, held until the slide has been drawn in the built-in fonts.
const WIDE_FONT =
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-600-normal.woff2';

test('fits the rows again when a template font arrives late', async ({ mount, page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/templates/tpl_h/assets/wide', async (route) => {
    await held;
    await route.fulfill({ path: WIDE_FONT, contentType: 'font/woff2' });
  });
  const items = texts('english', 5, 80);
  const slots = { ...LAYOUT_SLOTS.scales, question: FULLEST.question, statements: items };
  const control = questionControlView('scales', { roomSeesCounts: false });
  // The template sets its body text in the face it brings.
  const { template } = uploadedLook;
  const look: LookView = {
    ...uploadedLook,
    template: { ...template, type: { ...template.type, body: 'Harbour Body' } },
    fonts: [
      {
        family: 'Harbour Body',
        role: 'body',
        url: '/api/templates/tpl_h/assets/wide',
        weight: 600,
        style: 'normal',
      },
    ],
  };
  const slide = (shown: LookView) => (
    <div style={lookStyle(shown)}>
      {questionSlide({ layout: 'scales', slots, control, join: live, look: shown })}
    </div>
  );
  // The built-in fonts first: their arrival would hide a fit that misses the late one.
  const builtIn = await mount(slide({ ...look, fonts: [] }));
  await expectFits(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await builtIn.unmount();

  await mount(slide(look));
  await expectFits(page);
  const before = Number(await step(page));
  release();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.fonts).some(
          (face) => face.family.includes('Harbour Body') && face.status === 'loaded',
        ),
      ),
    )
    .toBe(true);
  await expectFits(page);
  expect(Number(await step(page))).toBeGreaterThan(before);
});

test('keeps the design sizes for rows that fit at them', async ({ mount, page }) => {
  await mount(longSlide('ranking', ['One', 'Two', 'Three', 'Four', 'Five']));
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', '0');
  const track = (await page.getByTestId(questionTrackTestId(0)).boundingBox())!;
  const next = (await page.getByTestId(questionTrackTestId(1)).boundingBox())!;
  expect(track.height).toBe(76);
  expect(next.y - track.y - track.height).toBe(24);
});

test('has its sizes settled by the first paint', async ({ mount, page }) => {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const sample = () => {
      // After the frame is painted.
      setTimeout(() => {
        const block = document.querySelector<HTMLElement>('[data-testid="question-slide-block"]');
        if (block) seen.push(block.dataset.step ?? 'none');
        requestAnimationFrame(sample);
      });
    };
    requestAnimationFrame(sample);
  });
  await mount(longSlide('scales', texts('english', 5, 80)));
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  await expect.poll(async () => (await seen()).length).toBeGreaterThan(5);
  expect(new Set(await seen())).toEqual(new Set([await step(page)]));
});

test('takes the same sizes on a slide drawn small, as a thumbnail is', async ({ mount, page }) => {
  const items = texts('english', 5, 80);
  const component = await mount(longSlide('scales', items));
  await settled(page);
  await expectFits(page);
  const full = await step(page);
  expect(Number(full)).toBeGreaterThan(0);
  await component.unmount();
  await mount(<div style={{ transform: 'scale(0.1)' }}>{longSlide('scales', items)}</div>);
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', full!);
});

test('keeps its sizes while the results come in', async ({ mount, page }) => {
  const component = await mount(<RankedStory order={[0, 1, 2]} />);
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', '0');
  await settled(page);
  // A size set by hand stays unless the rows are fitted again.
  await page.getByTestId(IDS.block).evaluate((el) => (el.dataset.step = '4'));
  await component.update(<RankedStory order={[2, 0, 1]} share={0.9} />);
  await expect(page.getByTestId(IDS.rows).locator('li').first()).toContainText('Unclear tickets');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', '4');
});

test('fits drawings in the tracks and the labels under them, clipping nothing', async ({
  mount,
  page,
}) => {
  await mount(<CurveStory texts={texts('english', 8, 80)} height={529} />);
  await expect
    .poll(async () => (await page.getByTestId(IDS.block).boundingBox())!.height)
    .toBeLessThanOrEqual(529);
  const track = page.getByTestId(questionTrackTestId(0));
  const drawn = (await track.locator('svg').boundingBox())!;
  expect((await track.boundingBox())!.height).toBe(drawn.height);
  await expect(track).toHaveCSS('overflow', 'visible');
  await expect(page.getByTestId(questionRowTestId(0))).toContainText('Counts for 0');
});

test('keeps its sizes when the drawings arrive, whatever their own height', async ({
  mount,
  page,
}) => {
  const items = texts('english', 5, 80);
  const component = await mount(<CurveStory texts={items} height={599} drawn={false} />);
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', /\d/);
  const before = await step(page);

  await component.update(<CurveStory texts={items} height={599} />);
  const track = page.getByTestId(questionTrackTestId(0));
  await expect(track.locator('svg')).toBeAttached();
  expect(await step(page)).toBe(before);
  const drawing = (await track.locator('svg').boundingBox())!;
  expect(drawing.height).toBeLessThanOrEqual((await track.boundingBox())!.height);
});

test('moves a row from where it stands after sizes that changed without a render', async ({
  mount,
  page,
}) => {
  const component = await mount(<RankedStory order={[0, 1, 2]} height={400} />);
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', '0');
  const moved = await recordMoves(page);
  const row = page.getByTestId(questionRowTestId(0));
  const top = async () => (await row.boundingBox())!.y;
  await page.getByTestId('body').evaluate((el) => (el.style.height = '330px'));
  await expect(page.getByTestId(IDS.block)).toHaveAttribute('data-step', '1');
  const stood = await top();

  await component.update(<RankedStory order={[1, 2, 0]} height={400} />);
  const [move] = (await moved()).filter(({ row: id }) => id === questionRowTestId(0));
  await expect.poll(async () => (await top()) - stood).toBeGreaterThan(100);
  await expect.poll(() => row.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(move.from).toBeCloseTo(stood - (await top()), 0);
});

test('draws a curve 101 px tall where there is room', async ({ mount, page }) => {
  await mount(<CurveStory texts={['One', 'Two', 'Three']} height={529} />);
  const track = page.getByTestId(questionTrackTestId(0));
  await expect.poll(async () => (await track.boundingBox())!.height).toBe(101);
});

// Records where each move starts, so the test doesn't race its end.
async function recordMoves(page: Page) {
  await page.evaluate(() => {
    const moves: { row: string; from: number }[] = [];
    Object.assign(window, { moves });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const [first] = keyframes as Keyframe[];
      moves.push({
        row: (this as HTMLElement).dataset.testid ?? '',
        from: parseFloat(String(first.transform).replace('translateY(', '')),
      });
      return animate.call(this, keyframes, options);
    };
  });
  return () =>
    page.evaluate(() =>
      (window as unknown as { moves: { row: string; from: number }[] }).moves.splice(0),
    );
}

test('moves a row when its place changes, and not with reduced motion', async ({ mount, page }) => {
  const component = await mount(<RankedStory order={null} />);
  const moved = await recordMoves(page);
  const row = page.getByTestId(questionRowTestId(2));
  const top = async () => (await row.boundingBox())!.y;
  const written = await top();
  const element = await row.elementHandle();

  // The reveal: the same element, moving from where it was.
  await component.update(<RankedStory order={[2, 0, 1]} />);
  await expect(page.getByTestId(IDS.rows).locator('li').first()).toContainText('Unclear tickets');
  expect(await element!.evaluate((el) => el.isConnected)).toBe(true);
  const [first] = (await moved()).filter(({ row: id }) => id === questionRowTestId(2));
  expect(first.from).toBeCloseTo(200, 0);
  await expect.poll(top).toBeCloseTo(written - 200, 0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await component.update(<RankedStory order={[0, 1, 2]} />);
  await expect(page.getByTestId(IDS.rows).locator('li').last()).toContainText('Unclear tickets');
  expect(await moved()).toEqual([]);
});

test('starts a move made mid-move from where the row is seen', async ({ mount, page }) => {
  const component = await mount(<RankedStory order={[0, 1, 2]} />);
  const moved = await recordMoves(page);
  const row = page.getByTestId(questionRowTestId(0));
  const top = async () => (await row.boundingBox())!.y;
  const start = await top();

  await component.update(<RankedStory order={[1, 2, 0]} />);
  // Held halfway, so the second move starts from a known place.
  const seen = await row.evaluate((el) => {
    const [animation] = el.getAnimations();
    animation.pause();
    animation.currentTime = 150;
    return el.getBoundingClientRect().y;
  });
  expect(seen).toBeGreaterThan(start + 1);
  expect(seen).toBeLessThan(start + 199);
  await moved();

  await component.update(<RankedStory order={[1, 0, 2]} />);
  const [second] = (await moved()).filter(({ row: id }) => id === questionRowTestId(0));
  // Its new place is the second, 100 px under the first.
  expect(second.from).toBeCloseTo(seen - (start + 100), 0);
  expect(await row.evaluate((el) => el.getAnimations().length)).toBe(1);
});

test('screenshot: a question with no live data', async ({ mount, page }) => {
  await mount(questionSlide({ layout: 'scales' }));
  await expect(page.getByTestId(IDS.rows)).toBeVisible();
  await expect(page).toHaveScreenshot('question-no-live-data.png');
});

test('screenshot: a question with hidden results', async ({ mount, page }) => {
  const control = questionControlView('ranking', { roomSeesCounts: false });
  const slots = { question: control.question, items: control.options };
  await mount(questionSlide({ layout: 'ranking', slots, control, join: live }));
  await expect(page.getByTestId(IDS.hiddenNote)).toBeVisible();
  await expect(page).toHaveScreenshot('question-hidden.png');
});
