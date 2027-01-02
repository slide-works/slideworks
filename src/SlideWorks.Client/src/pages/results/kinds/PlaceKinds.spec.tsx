import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { talk } from '../../../test-support/fixtures/talkResults';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { AnswerKind, RoundAnswers, TalkRound } from '../types';
import { Grid } from './Grid';
import { Guess } from './Guess';
import { Pin } from './Pin';

type Of<K extends AnswerKind> = Extract<RoundAnswers, { kind: K }>;

// The sample talk's first round of a kind, with its answers.
function sample<K extends AnswerKind>(kind: K): { round: TalkRound; answers: Of<K> } {
  const round = talk.questions.flatMap((q) => q.rounds).find((r) => r.answers.kind === kind)!;
  return { round, answers: round.answers as Of<K> };
}

const guess = sample('guess');
const grid = sample('grid');
const pin = sample('pin');
const shared = { deckId: 'd1', readAt: 1 };

const picture = (page: Page, width: number, height: number) =>
  page.route('**/api/images/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#dde3ee"/></svg>`,
    }),
  );

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// The pairs of names that cover one another, and the names that leave the card.
async function clashes(names: Locator, card: Locator) {
  const edge = (await card.boundingBox())!;
  const boxes = await Promise.all((await names.all()).map(async (n) => (await n.boundingBox())!));
  const over = boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .filter(
        (b) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      ),
  );
  const out = boxes.filter((b) => b.x < edge.x || b.x + b.width > edge.x + edge.width);
  return over.length + out.length;
}

test('Guess_WhenTheRealNumberWasShown_ShouldSayIt', async ({ mount, page }) => {
  await mount(<Guess {...shared} {...guess} />);

  await expect(page.getByTestId(IDS.guessMiddle)).toHaveText('Middle guess 180');
  await expect(page.getByTestId(IDS.guessReal)).toHaveText('Real number 236');
  await expect(page.getByTestId(IDS.guessBin)).toHaveCount(20);
  await expect(page.getByTestId(IDS.guessBin).nth(1)).toHaveText('25 to 50: 1 guess');
  await expect(page.getByTestId(IDS.guessBin).nth(2)).toHaveText('50 to 75: 2 guesses');
});

test('says nothing about a real number that wasn’t shown', async ({ mount, page }) => {
  const { real, ...answers } = guess.answers;
  expect(real).toBeDefined();

  const component = await mount(<Guess {...shared} round={guess.round} answers={answers} />);

  await expect(page.getByTestId(IDS.guessMiddle)).toBeVisible();
  await expect(page.getByTestId(IDS.guessReal)).toHaveCount(0);
  await expect(component).not.toContainText(/real number/i);
  await expect(component.locator('line')).toHaveCount(1);
});

test('keeps the words of two marks on one spot apart, on both halves', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({ content: ':root { font-size: 32px }' });
  const at = (value: number) => (
    <div className="p-4">
      <Guess
        {...shared}
        round={guess.round}
        answers={{ ...guess.answers, middle: value, real: value }}
      />
    </div>
  );
  const component = await mount(at(30));
  const words = page.locator(
    `[data-testid="${IDS.guessMiddle}"], [data-testid="${IDS.guessReal}"]`,
  );

  for (const value of [30, 470]) {
    await component.update(at(value));

    await expect(words).toHaveCount(2);
    await expect.poll(() => clashes(words, page.getByTestId(IDS.guess))).toBe(0);
    expect(await overflow(page)).toBe(0);
  }
});

test('draws one bin, and nobody’s guess without an error', async ({ mount, page }) => {
  const one = { ...guess.answers, bins: [{ from: 0, to: 500, count: 3 }], real: undefined };
  const component = await mount(<Guess {...shared} round={guess.round} answers={one} />);

  await expect(page.getByTestId(IDS.guessBin)).toHaveText('0 to 500: 3 guesses');
  const bar = (await component.locator('rect').boundingBox())!;
  const drawing = (await component.locator('svg').boundingBox())!;
  expect(bar.width).toBeGreaterThan(drawing.width * 0.9);

  await component.update(
    <Guess
      {...shared}
      round={guess.round}
      answers={{ ...one, bins: [{ from: 0, to: 500, count: 0 }], middle: null }}
    />,
  );

  await expect(page.getByTestId(IDS.guessMiddle)).toHaveCount(0);
  await expect(component.locator('line')).toHaveCount(0);
});

const ideas = (...items: Of<'grid'>['items']): Of<'grid'> => ({ ...grid.answers, items });

test('Grid_WhenTwoIdeasShareAPlace_ShouldNameBoth', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const answers = ideas(
    { text: 'Smaller changes', x: 880, y: 120 },
    { text: 'Review rota', x: 880, y: 120 },
  );

  await mount(
    <div className="p-8">
      <Grid {...shared} round={grid.round} answers={answers} />
    </div>,
  );

  const names = page.getByTestId(IDS.grid).locator('[data-item]');
  await expect(names).toHaveText(['Smaller changes', 'Review rota']);
  await expect(names.first()).toBeVisible();
  await expect(names.last()).toBeVisible();
  await expect.poll(() => clashes(names, page.getByTestId(IDS.grid))).toBe(0);
  await expect(page.getByTestId(IDS.gridItem)).toHaveText([
    '1. Smaller changes: Lots of effort, Small payoff',
    '2. Review rota: Lots of effort, Small payoff',
  ]);
});

test('turns a name to the left of its dot past the middle', async ({ mount, page }) => {
  await mount(
    <Grid
      {...shared}
      round={grid.round}
      answers={ideas({ text: 'Near', x: 200, y: 800 }, { text: 'Far', x: 900, y: 200 })}
    />,
  );

  const dots = page.getByTestId(IDS.gridDot);
  const names = page.getByTestId(IDS.grid).locator('[data-item]');
  const box = async (locator: Locator) => (await locator.boundingBox())!;
  expect((await box(names.first())).x).toBeGreaterThan((await box(dots.first())).x);
  expect((await box(names.last())).x).toBeLessThan((await box(dots.last())).x);
  // From the bottom: the idea with the higher y is drawn higher.
  expect((await box(dots.first())).y).toBeLessThan((await box(dots.last())).y);
});

test('doesn’t draw an idea nobody placed, and names it as not placed', async ({ mount, page }) => {
  await mount(
    <Grid
      {...shared}
      round={grid.round}
      answers={ideas({ text: 'Placed', x: 100, y: 100 }, { text: 'Rewrite', x: null, y: null })}
    />,
  );

  await expect(page.getByTestId(IDS.gridDot)).toHaveCount(1);
  await expect(page.getByTestId(IDS.gridItem).last()).toHaveText('2. Rewrite: not placed');
  await expect(page.getByTestId(IDS.gridItem).last()).not.toHaveCSS('position', 'absolute');
  await expect(page.getByTestId(IDS.gridItem).first()).toHaveCSS('position', 'absolute');
});

for (const [size, font] of [
  [320, 16],
  [320, 32],
  [360, 32],
] as const) {
  test(`holds long and Thai and Arabic words at ${size} px, ${font} px text`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: size, height: 900 });
    await page.addStyleTag({ content: `:root { font-size: ${font}px }` });
    const long = 'Lots of effort and a great deal more of it than anyone planned for';
    const answers: Of<'grid'> = {
      ...ideas(
        { text: 'x'.repeat(200), x: 100, y: 900 },
        { text: 'เขียน pull request ให้เล็กลง', x: 500, y: 500 },
        { text: 'اطلب المراجعة في وقت أبكر', x: 1000, y: 0 },
      ),
      x: [long, long],
      y: [long, 'y'.repeat(80)],
    };

    await mount(
      <div className="p-4">
        <div className="panel p-4">
          <Grid {...shared} round={grid.round} answers={answers} />
        </div>
      </div>,
    );

    await expect(page.getByTestId(IDS.gridItem)).toHaveCount(3);
    // With large text the dots carry numbers and the list names them; otherwise the names stand beside the dots.
    const large = font > 16;
    const list = page.getByTestId(IDS.gridItem).first();
    await expect(list).toHaveCSS('position', large ? 'static' : 'absolute');
    await expect(page.getByTestId(IDS.grid).locator('[data-item]').first()).toBeVisible({
      visible: !large,
    });
    await expect(page.getByTestId(IDS.gridDot).first()).toHaveText('1');
    expect(await overflow(page)).toBe(0);
  });
}

test('draws nothing for axis ends with no label', async ({ mount }) => {
  const component = await mount(
    <Grid {...shared} round={grid.round} answers={{ ...grid.answers, x: ['', ''], y: ['', ''] }} />,
  );

  await expect(component).not.toContainText(/[←→↑↓]/);
});

test('Pin_WhenThePictureFails_ShouldStillShowTheDots', async ({ mount, page }) => {
  await page.route('**/api/images/*', (route) => route.fulfill({ status: 404 }));

  const component = await mount(<Pin {...shared} {...pin} />);

  await expect(component).toContainText("The picture couldn't be loaded.");
  await expect(component.locator('img')).toHaveCount(0);
  await expect(page.getByTestId(IDS.pinDot)).toHaveCount(4);
  for (const dot of await page.getByTestId(IDS.pinDot).all()) await expect(dot).toBeVisible();
  await expect(page.getByTestId(IDS.pinBusiest)).toContainText(
    'Busiest part of the picture: middle, 21 pins',
  );
  await expect(page.getByTestId(IDS.pinBusiest)).toContainText(pin.answers.alt);
});

test('gives a dot an area that goes with its pins', async ({ mount, page }) => {
  await picture(page, 600, 300);

  await mount(<Pin {...shared} {...pin} />);

  const areas = await page
    .getByTestId(IDS.pinDot)
    .evaluateAll((dots) => dots.map((dot) => dot.getBoundingClientRect().width ** 2));
  // The sample's dots have 3, 12, 9 and 6 pins.
  expect(areas.map((area) => Math.round((area / areas[0]) * 3))).toEqual([3, 12, 9, 6]);
});

for (const [name, width, height] of [
  ['very tall', 100, 1000],
  ['very wide', 2000, 100],
] as const) {
  test(`keeps the shape of a ${name} picture, and a pin in its place`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await picture(page, width, height);

    await mount(
      <div className="p-4">
        <Pin {...shared} {...pin} />
      </div>,
    );

    const image = page.getByTestId(IDS.pin).locator('img');
    const shape = () =>
      image.evaluate((el) => el.getBoundingClientRect().width / el.getBoundingClientRect().height);
    await expect.poll(async () => (await shape()) / (width / height)).toBeCloseTo(1, 1);
    const box = (await image.boundingBox())!;
    // The first dot is at 150 from the left and 710 from the top.
    const dot = (await page.getByTestId(IDS.pinDot).first().boundingBox())!;
    expect((dot.x + dot.width / 2 - box.x) / box.width).toBeCloseTo(0.15, 1);
    expect((dot.y + dot.height / 2 - box.y) / box.height).toBeCloseTo(0.71, 1);
    expect(box.height).toBeLessThanOrEqual(320.5);
    expect(await overflow(page)).toBe(0);
  });
}

for (const width of [720, 360]) {
  test(`screenshot: PlaceKinds ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await picture(page, 600, 300);

    const cards = await mount(
      <div className="flex flex-col gap-4 bg-panel p-4">
        <Guess {...shared} {...guess} />
        <Grid {...shared} {...grid} />
        <Pin {...shared} {...pin} />
      </div>,
    );
    await expect(page.getByTestId(IDS.pin).locator('img')).toHaveJSProperty('complete', true);

    await expect(cards).toHaveScreenshot(`place-kinds-${width}.png`);
  });
}
