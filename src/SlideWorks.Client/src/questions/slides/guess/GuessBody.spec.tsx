import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import type { UiLanguage } from '@slideworks/core/i18n/i18n';
import { ScreenLanguage } from '../../../i18n/ScreenLanguage';
import type { PollControlView } from '../../../polls/types';
import { JoinProvider } from '../../../slides/JoinContext';
import { PollScreenProvider } from '../../../slides/PollContext';
import { pollScreenOf, type PollScreen } from '../../../slides/PollContext';
import { SlideRenderer } from '../../../slides/SlideRenderer';
import type { Slots } from '../../../slides/slots';
import { contrastRatio } from '../../../templates/editor/contrast';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { lookViewOf, PALETTES } from '../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../test-support/fixtures/questionStates';
import { deckPlay } from '../../../test-support/fixtures/screens';
import type { GuessResults } from '../../types';
import { overflows } from '../releaseTwoSlide.helpers';
import { QUESTION_SLIDE_TEST_IDS as SLIDE } from '../testIds';
import { GUESS_SLIDE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const live = { ...deckPlay.join, live: true };
const TWO_LINES =
  'How many pull requests did we merge into the main branch over the whole of last month?';
const sample = questionControlView('guess').results as GuessResults;

// Bins as C3 has them, with `counts` guesses by bin number.
function resultsOf(
  lowest: number,
  highest: number,
  width: number,
  counts: Record<number, number>,
  middle: number,
): GuessResults {
  const unit = highest - lowest < 20;
  const total = unit ? highest - lowest + 1 : Math.ceil((highest - lowest) / width);
  return {
    type: 'guess',
    bins: Array.from({ length: total }, (_, i) => {
      const from = lowest + i * width;
      return { from, to: unit ? from : Math.min(highest, from + width), count: counts[i] ?? 0 };
    }),
    middle,
  };
}

type Shown = {
  lowest?: number;
  highest?: number;
  results?: GuessResults;
  // The real number, shown.
  answer?: number;
  question?: string;
  palette?: string;
  view?: Partial<PollControlView>;
  screen?: Partial<PollScreen>;
  noLiveData?: boolean;
};

// The whole slide with the presenter's view behind it.
function guessSlide({
  lowest = 0,
  highest = 500,
  results = sample,
  answer,
  question = TWO_LINES,
  palette = 'cobalt',
  view = {},
  screen = {},
  noLiveData = false,
}: Shown = {}) {
  const slots: Slots['guess'] = { question, lowest, highest };
  const base = questionControlView('guess', {
    ask: { type: 'guess', lowest, highest },
    results,
    roomSeesCounts: true,
    ...(answer === undefined ? {} : { phase: 'closed', answerShown: true }),
  });
  const source = pollScreenOf({
    ...base,
    settings: { ...base.settings, answer: answer ?? base.settings.answer },
    ...view,
  })!;
  return (
    <JoinProvider deckId={deckPlay.id} join={live} owner={false}>
      <PollScreenProvider
        source={noLiveData ? null : { ...source, screen: { ...source.screen, ...screen } }}
      >
        <SlideRenderer
          slide={{ number: base.slide, layout: 'guess', part: null, deepDive: false, slots }}
          deck={{
            title: 'Ship smaller',
            author: 'Sam Rivera',
            parts: [],
            deepDives: [],
            look: lookViewOf('talk', palette),
          }}
          total={8}
          step={0}
        />
      </PollScreenProvider>
    </JoinProvider>
  );
}

const fonts = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('not drawn');
  return found;
}

type Box = Awaited<ReturnType<typeof box>>;
const apart = (a: Box, b: Box) =>
  a.x + a.width <= b.x + 0.5 ||
  b.x + b.width <= a.x + 0.5 ||
  a.y + a.height <= b.y + 0.5 ||
  b.y + b.height <= a.y + 0.5;

// Each bar's left edge, width and height, as shares of the line under it.
async function bars(page: Page) {
  const axis = await box(page.getByTestId(IDS.axis));
  const all = await page.getByTestId(IDS.bar).all();
  return Promise.all(
    all.map(async (bar) => {
      const b = await box(bar);
      return {
        left: (b.x - axis.x) / axis.width,
        right: (b.x + b.width - axis.x) / axis.width,
        height: b.height,
        floor: b.y + b.height - axis.y,
      };
    }),
  );
}

test('draws a bar for each bin at its place', async ({ mount, page }) => {
  // 37 to 412 in twenties: the last bin is 15 wide.
  const results = resultsOf(37, 412, 20, { 0: 4, 9: 2, 18: 1 }, 57);
  await mount(guessSlide({ lowest: 37, highest: 412, results }));
  await expect(page.getByTestId(IDS.bar)).toHaveCount(3);
  await fonts(page);

  const drawn = await bars(page);
  const places = [
    [37, 57],
    [217, 237],
    [397, 412],
  ];
  places.forEach(([from, to], i) => {
    expect(drawn[i].left * 375 + 37).toBeGreaterThan(from);
    expect(drawn[i].left * 375 + 37).toBeLessThan(from + 1.5);
    expect(drawn[i].right * 375 + 37).toBeLessThan(to);
    expect(drawn[i].right * 375 + 37).toBeGreaterThan(to - 1.5);
    expect(Math.abs(drawn[i].floor)).toBeLessThan(1);
  });
  expect(drawn[1].height / drawn[0].height).toBeCloseTo(0.5, 1);
  expect(drawn[2].height / drawn[0].height).toBeCloseTo(0.25, 1);
  await expect(page.getByTestId(IDS.middle)).toHaveText('Middle guess: 57');
});

test('gives each number of a small range its own bar, with the number under its middle', async ({
  mount,
  page,
}) => {
  const results = resultsOf(0, 1, 1, { 0: 3, 1: 1 }, 0);
  await mount(guessSlide({ lowest: 0, highest: 1, results }));
  await expect(page.getByTestId(IDS.tick)).toHaveText(['0', '1']);
  await expect(page.getByTestId(IDS.bar)).toHaveCount(2);
  await fonts(page);

  const [zero, one] = await bars(page);
  const axis = await box(page.getByTestId(IDS.axis));
  for (const [i, bar] of [zero, one].entries()) {
    const tick = await box(page.getByTestId(IDS.tick).nth(i));
    const middle = (tick.x + tick.width / 2 - axis.x) / axis.width;
    expect(middle).toBeCloseTo((bar.left + bar.right) / 2, 2);
    expect(middle).toBeCloseTo(0.25 + i / 2, 2);
  }
});

const CROWDS: { name: string; counts: Record<number, number>; bars: number }[] = [
  { name: 'one guess', counts: { 6: 1 }, bars: 1 },
  { name: 'every guess in one bin', counts: { 6: 1000 }, bars: 1 },
  { name: 'one among 1,000 guesses', counts: { 0: 1, 6: 999 }, bars: 2 },
];

for (const crowd of CROWDS) {
  test(`draws ${crowd.name}`, async ({ mount, page }) => {
    await mount(guessSlide({ results: resultsOf(0, 500, 25, crowd.counts, 150) }));
    await expect(page.getByTestId(IDS.bar)).toHaveCount(crowd.bars);
    await fonts(page);

    const drawn = await bars(page);
    const plot = await box(page.locator('.sw-body'));
    for (const bar of drawn) {
      expect(bar.height).toBeGreaterThanOrEqual(6);
      expect(bar.height).toBeLessThan(plot.height);
    }
    expect(Math.max(...drawn.map((bar) => bar.height))).toBeGreaterThan(290);
    expect(await overflows(page)).toBe(0);
  });
}

test('marks the real number only once it is shown', async ({ mount, page }) => {
  const shown = {
    lowest: 0,
    highest: 90000,
    results: resultsOf(0, 90000, 5000, { 2: 5 }, 12000),
  };
  // The screen holds the number, but the answer isn't shown.
  const component = await mount(
    guessSlide({ ...shown, screen: { answer: 41397, answerShown: false } }),
  );
  await expect(page.getByTestId(IDS.bar)).toHaveCount(1);
  await expect(page.getByTestId(IDS.line)).toHaveCount(0);
  await expect(page.getByTestId(IDS.real)).toHaveCount(0);
  const markup = await component.evaluate((node) => node.parentElement!.innerHTML);
  expect(markup).toContain('guess-slide-bar');
  expect(markup).not.toMatch(/41[,.\s]?397/);
  // Where the number would stand, as a share of the range.
  expect(markup).not.toContain('45.99');

  await component.update(guessSlide({ ...shown, answer: 41397 }));
  await expect(page.getByTestId(IDS.real)).toHaveText('41,397the real number');
  await fonts(page);
  const axis = await box(page.getByTestId(IDS.axis));
  const line = await box(page.getByTestId(IDS.line));
  expect((line.x + line.width / 2 - axis.x) / axis.width).toBeCloseTo(41397 / 90000, 2);
});

test('marks a real number of 0', async ({ mount, page }) => {
  await mount(guessSlide({ answer: 0 }));

  await expect(page.getByTestId(IDS.real)).toHaveText('0the real number');
  await expect(page.getByTestId(IDS.line)).toHaveCount(1);
});

test('draws the shown answer at once, with nothing left to animate', async ({ mount, page }) => {
  await mount(guessSlide({ answer: 437 }));
  await expect(page.getByTestId(IDS.line)).toBeVisible();

  const running = await page.evaluate(() => document.getAnimations().length);
  expect(running).toBe(0);
  await expect(page.getByTestId(IDS.line)).toHaveCSS('opacity', '1');
  await expect(page.getByTestId(IDS.real)).toHaveCSS('opacity', '1');
});

const ENDS: { language: UiLanguage; highest: number; width: number; middle: number }[] = [
  { language: 'en', highest: 500, width: 25, middle: 156 },
  { language: 'de', highest: 1_000_000_000, width: 50_000_000, middle: 999_999_999 },
];

for (const { language, highest, width, middle } of ENDS) {
  test(`keeps the real number's words on the slide at both ends, in ${language}`, async ({
    mount,
    page,
  }) => {
    // Bars in the first and last bins, and none where most of the answers below stand.
    const results = resultsOf(0, highest, width, { 0: 9, 19: 9 }, middle);
    const slide = (answer: number) => (
      <ScreenLanguage language={language}>
        {guessSlide({ highest, results, answer })}
      </ScreenLanguage>
    );
    const component = await mount(slide(0));
    for (const answer of [0, highest * 0.59, highest * 0.61, middle, highest]) {
      await component.update(slide(Math.round(answer)));
      await expect(page.getByTestId(IDS.real)).toContainText(
        Math.round(answer).toLocaleString(language),
      );
      await fonts(page);
      const body = await box(page.locator('.sw-body'));
      expect(Math.floor(body.height)).toBe(529);
      const real = await box(page.getByTestId(IDS.real));
      const line = await box(page.getByTestId(IDS.line));
      expect(apart(real, await box(page.getByTestId(IDS.middle)))).toBe(true);
      expect(apart(real, line)).toBe(true);
      expect(await overflows(page)).toBe(0);
    }
  });
}

const RANGES = [
  { lowest: 0, highest: 500, ticks: ['0', '100', '200', '300', '400', '500'] },
  { lowest: 37, highest: 412, ticks: ['37', '100', '200', '300', '412'] },
  { lowest: 0, highest: 1, ticks: ['0', '1'] },
  { lowest: 3, highest: 7, ticks: ['3', '4', '5', '6', '7'] },
  {
    lowest: 0,
    highest: 1_000_000_000,
    ticks: ['0', '200,000,000', '400,000,000', '600,000,000', '800,000,000', '1,000,000,000'],
  },
  // Long numbers close to an end: the round ones that would touch them are left out.
  { lowest: 999_999_190, highest: 1_000_000_000, ticks: null },
];

for (const { lowest, highest, ticks } of RANGES) {
  test(`puts round numbers under the line from ${lowest} to ${highest}`, async ({
    mount,
    page,
  }) => {
    const width = highest - lowest < 20 ? 1 : (highest - lowest) / 20;
    const results = resultsOf(lowest, highest, Math.ceil(width), { 0: 1 }, lowest);
    await mount(guessSlide({ lowest, highest, results }));
    const found = page.getByTestId(IDS.tick);
    await expect(found.first()).toHaveText(lowest.toLocaleString('en'));
    await expect(found.last()).toHaveText(highest.toLocaleString('en'));
    if (ticks !== null) await expect(found).toHaveText(ticks);
    await fonts(page);

    const boxes = await Promise.all((await found.all()).map(box));
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < boxes.length; i++)
      expect(boxes[i].x - (boxes[i - 1].x + boxes[i - 1].width)).toBeGreaterThan(8);
    expect(await overflows(page)).toBe(0);
  });
}

test("groups the numbers in the reader's language", async ({ mount, page }) => {
  await mount(
    <ScreenLanguage language="de">
      {guessSlide({
        highest: 10_000,
        results: resultsOf(0, 10_000, 500, { 3: 2 }, 1750),
        answer: 4200,
      })}
    </ScreenLanguage>,
  );

  await expect(page.getByTestId(IDS.tick).last()).toHaveText('10.000');
  await expect(page.getByTestId(IDS.middle)).toContainText('1.750');
  await expect(page.getByTestId(IDS.real)).toContainText('4.200');
});

const NEAR_THE_CROWD: { name: string; shown: Shown; answers: number[] }[] = [
  { name: 'in a range of 500', shown: {}, answers: [100, 130, 156, 390] },
  {
    name: 'from 0 to 1',
    shown: { highest: 1, results: resultsOf(0, 1, 1, { 0: 7, 1: 7 }, 1) },
    answers: [0, 1],
  },
  {
    name: 'in a billion',
    shown: {
      highest: 1_000_000_000,
      results: resultsOf(0, 1_000_000_000, 50_000_000, { 0: 9, 10: 9, 11: 9, 19: 9 }, 500_000_000),
    },
    answers: [0, 500_000_000, 590_000_000, 610_000_000, 1_000_000_000],
  },
];

for (const { name, shown, answers } of NEAR_THE_CROWD) {
  test(`keeps the real number's words off every bar ${name}`, async ({ mount, page }) => {
    const component = await mount(guessSlide(shown));
    await expect(page.getByTestId(IDS.bar).first()).toBeVisible();
    await fonts(page);
    const heights = async () => (await bars(page)).map((bar) => bar.height);
    const before = await heights();

    for (const answer of answers) {
      await component.update(guessSlide({ ...shown, answer }));
      await expect(page.getByTestId(IDS.real)).toContainText(answer.toLocaleString('en'));
      await settled(page);
      const words = await box(page.getByTestId(IDS.real));
      const all = await page.getByTestId(IDS.bar).all();
      expect(all.length).toBeGreaterThan(0);
      for (const bar of all) expect(apart(words, await box(bar))).toBe(true);
      // The line runs up through the words' band, and no bar moved at the reveal.
      expect((await box(page.getByTestId(IDS.line))).y).toBeLessThanOrEqual(words.y + 0.5);
      expect(await heights()).toEqual(before);
    }
  });
}

test('marks a shown number that nobody guessed at, with no bars', async ({ mount, page }) => {
  const nobody = { results: resultsOf(0, 500, 25, {}, 0), view: { answered: 0 } };
  nobody.results.middle = null;
  await mount(guessSlide({ ...nobody, answer: 137 }));

  await expect(page.getByTestId(IDS.real)).toHaveText('137the real number');
  await expect(page.getByTestId(IDS.line)).toHaveCount(1);
  await expect(page.getByTestId(IDS.tick)).toHaveText(['0', '100', '200', '300', '400', '500']);
  await expect(page.getByTestId(IDS.bar)).toHaveCount(0);
  await expect(page.getByTestId(IDS.middle)).toHaveCount(0);
  await expect(page.getByTestId(IDS.invite)).toHaveCount(0);
  await fonts(page);
  const axis = await box(page.getByTestId(IDS.axis));
  const line = await box(page.getByTestId(IDS.line));
  expect((line.x + line.width / 2 - axis.x) / axis.width).toBeCloseTo(137 / 500, 2);
  expect(await overflows(page)).toBe(0);
});

test('keeps a narrow last bin wide enough to see', async ({ mount, page }) => {
  // 0 to 501 in fifties: the last bin is 1 wide.
  await mount(guessSlide({ highest: 501, results: resultsOf(0, 501, 50, { 9: 9, 10: 9 }, 500) }));
  await expect(page.getByTestId(IDS.bar)).toHaveCount(2);
  await fonts(page);

  const axis = await box(page.getByTestId(IDS.axis));
  const last = await box(page.getByTestId(IDS.bar).last());
  expect(last.width).toBeGreaterThanOrEqual(14);
  expect(last.width).toBeLessThan(20);
  expect(last.x + last.width).toBeLessThanOrEqual(axis.x + axis.width);
  expect(last.x + last.width).toBeGreaterThan(axis.x + axis.width - 2);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`moves the bars to their new height, motion ${reducedMotion}`, async ({ mount, page }) => {
    await page.emulateMedia({ reducedMotion });
    const slide = (tallest: number) =>
      guessSlide({ results: resultsOf(0, 500, 25, { 2: 5, 6: tallest }, 150) });
    const component = await mount(slide(5));
    await expect(page.getByTestId(IDS.bar)).toHaveCount(2);
    await fonts(page);
    // The first drawing is the end state.
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    const before = (await box(page.getByTestId(IDS.bar).first())).height;

    await component.update(slide(10));
    const moving = await page
      .getByTestId(IDS.bar)
      .first()
      .evaluate((bar) => {
        bar.getBoundingClientRect();
        return bar
          .getAnimations()
          .map((animation) => [
            (animation as CSSTransition).transitionProperty,
            animation.effect!.getTiming().duration,
          ]);
      });
    expect(moving).toEqual(reducedMotion === 'reduce' ? [] : [['height', 600]]);
    await settled(page);
    expect((await box(page.getByTestId(IDS.bar).first())).height).toBeCloseTo(before / 2, 0);
  });
}

test("can read the line and the number with a template's pale green", async ({ mount, page }) => {
  await mount(guessSlide({ answer: 212 }));
  await expect(page.getByTestId(IDS.line)).toBeVisible();
  await page
    .locator('.sw-frame')
    .evaluate((frame) => (frame as HTMLElement).style.setProperty('--sw-good', '#bbf7d0'));
  await settled(page);

  const seen = await colours(page);
  expect(contrastRatio('#bbf7d0', seen.paper)).toBeLessThan(1.5);
  expect(contrastRatio(seen.line, seen.paper)).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(seen.number, seen.paper)).toBeGreaterThanOrEqual(3);
});

const NOTHING_TO_DRAW: { name: string; shown: Shown }[] = [
  { name: 'results are hidden', shown: { view: { roomSeesCounts: false } } },
  { name: 'the round is not open yet', shown: { view: { phase: 'draft' } } },
  { name: 'nobody has guessed', shown: { view: { answered: 0 } } },
  {
    name: 'nobody guessed and the answer is not shown',
    shown: { view: { phase: 'closed', answered: 0 } },
  },
  { name: 'there is no live data', shown: { noLiveData: true } },
];

for (const { name, shown } of NOTHING_TO_DRAW) {
  test(`invites the room to guess while ${name}`, async ({ mount, page }) => {
    await mount(guessSlide({ lowest: 0, highest: 1_000_000, ...shown }));

    await expect(page.getByTestId(IDS.invite)).toHaveText(
      'Guess on your phone, from 0 to 1,000,000',
    );
    await expect(page.getByTestId(IDS.bar)).toHaveCount(0);
    await expect(page.getByTestId(IDS.axis)).toHaveCount(0);
    await expect(page.getByTestId(IDS.middle)).toHaveCount(0);
    await fonts(page);
    expect(await overflows(page)).toBe(0);
  });
}

test('is heard as the count, the middle guess and the real number', async ({ mount, page }) => {
  await mount(guessSlide({ answer: 212 }));
  await expect(page.getByTestId(IDS.real)).toBeVisible();

  const heard = await page.locator('.sw-layout').ariaSnapshot();
  expect(heard).toContain('38 answers');
  expect(heard).toContain('Middle guess: 156');
  expect(heard).toContain('212 the real number');
  // The numbers under the line are part of the drawing.
  expect(heard).not.toContain('400');
});

// The colours as sRGB, whatever way the stylesheet wrote them: the paper, and what is drawn or written on it by
// test id, `edge` being a bar's outline.
const colours = (page: Page) =>
  page.evaluate((ids) => {
    const context = document.createElement('canvas').getContext('2d')!;
    const hex = (colour: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    };
    const find = (id: string) => document.querySelector(`[data-testid="${id}"]`);
    const of = (
      element: Element | null | undefined,
      read: (style: CSSStyleDeclaration) => string,
    ) => (element ? hex(read(getComputedStyle(element))) : '');
    const edge = (style: CSSStyleDeclaration) => /(?:rgb|color)\([^)]*\)/.exec(style.boxShadow)![0];
    const real = find(ids.real);
    return {
      paper: of(document.querySelector('.sw-frame'), (style) => style.backgroundColor),
      edge: of(find(ids.bar), edge),
      line: of(find(ids.line), (style) => style.backgroundColor),
      number: of(real?.children[0], (style) => style.color),
      words: of(real?.children[1], (style) => style.color),
      middle: of(find(ids.middle), (style) => style.color),
      tick: of(find(ids.tick), (style) => style.color),
    };
  }, IDS);

// Waits for the bars' fade, which runs when the screen changes under the room's eyes.
const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished)).then(
      () => undefined,
    ),
  );

for (const palette of PALETTES) {
  for (const surface of ['light', 'dark']) {
    test(`can be read on ${palette.name}, ${surface}, before and after the answer`, async ({
      mount,
      page,
    }) => {
      const component = await mount(guessSlide({ palette: palette.name }));
      await expect(page.getByTestId(IDS.bar).first()).toBeVisible();
      await page
        .locator('.sw-frame')
        .evaluate((frame, value) => frame.setAttribute('data-surface', value), surface);
      await settled(page);
      const before = await colours(page);
      expect(contrastRatio(before.edge, before.paper)).toBeGreaterThanOrEqual(3);

      await component.update(guessSlide({ palette: palette.name, answer: 212 }));
      await expect(page.getByTestId(IDS.line)).toBeVisible();
      await settled(page);
      const seen = await colours(page);
      expect(seen.edge).not.toBe(before.edge);
      const against = (colour: string) => contrastRatio(colour, seen.paper);

      expect(against(seen.edge)).toBeGreaterThanOrEqual(3);
      expect(against(seen.line)).toBeGreaterThanOrEqual(3);
      // Large text.
      expect(against(seen.number)).toBeGreaterThanOrEqual(3);
      expect(against(seen.words)).toBeGreaterThanOrEqual(4.5);
      expect(against(seen.middle)).toBeGreaterThanOrEqual(4.5);
      expect(against(seen.tick)).toBeGreaterThanOrEqual(4.5);
    });
  }
}

const SCREENSHOTS: { name: string; shown: Shown }[] = [
  { name: 'spread', shown: {} },
  { name: 'answer-shown', shown: { answer: 212 } },
  {
    name: 'billion',
    shown: {
      highest: 1_000_000_000,
      results: resultsOf(0, 1_000_000_000, 50_000_000, { 3: 4, 4: 9, 5: 6, 11: 2 }, 240_000_000),
      answer: 1_000_000_000,
    },
  },
  { name: 'midnight', shown: { palette: 'midnight', answer: 212 } },
  { name: 'hidden', shown: { view: { roomSeesCounts: false } } },
];

for (const { name, shown } of SCREENSHOTS) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    const component = await mount(guessSlide({ question: LAYOUT_SLOTS.guess.question, ...shown }));
    await expect(page.getByTestId(SLIDE.kicker)).toHaveText('Guess the number');
    await expect(page.getByTestId(name === 'hidden' ? IDS.invite : IDS.middle)).toBeVisible();
    await fonts(page);
    await expect(component).toHaveScreenshot(`guess-${name}.png`);
  });
}
