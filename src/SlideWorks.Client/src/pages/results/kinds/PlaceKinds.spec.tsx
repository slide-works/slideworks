import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { talk } from '../../../test-support/fixtures/talkResults';
import { QuestionCard } from '../QuestionCard';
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

test('puts the mark of a line past the middle on the side of its line', async ({ mount, page }) => {
  const answers = { ...guess.answers, middle: 100, real: 450 };

  const component = await mount(<Guess {...shared} round={guess.round} answers={answers} />);

  const drawing = (await component.locator('svg').boundingBox())!;
  for (const [testId, value] of [
    [IDS.guessMiddle, 100],
    [IDS.guessReal, 450],
  ] as const) {
    const sample = (await page.getByTestId(testId).locator('[data-sample]').boundingBox())!;
    expect(Math.abs(sample.x - drawing.x - (value / 500) * drawing.width)).toBeLessThan(8);
  }
});

test('puts the lowest and highest under their bars when each number has one', async ({ mount }) => {
  const bins = [1, 2, 3, 4, 5].map((from) => ({ from, to: from, count: from }));

  const component = await mount(
    <Guess
      {...shared}
      round={guess.round}
      answers={{ ...guess.answers, lowest: 1, highest: 5, bins, middle: 3, real: undefined }}
    />,
  );

  const centre = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return box.x + box.width / 2;
  };
  const ends = component.locator('p[aria-hidden] > span');
  const bars = component.locator('rect');
  expect(await centre(ends.first())).toBeCloseTo(await centre(bars.first()), 0);
  expect(await centre(ends.last())).toBeCloseTo(await centre(bars.last()), 0);
});

test('keeps a number whole at 320 px with 200% text', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({ content: ':root { font-size: 32px }' });
  const value = 512_345_678;
  const answers = {
    ...guess.answers,
    lowest: 0,
    highest: 1_000_000_000,
    bins: [{ from: 0, to: 1_000_000_000, count: 1 }],
    middle: value,
    real: value,
  };

  await mount(
    <div className="p-4">
      <div className="panel p-4">
        <Guess {...shared} round={guess.round} answers={answers} />
      </div>
    </div>,
  );

  // A number in two pieces has two boxes.
  const pieces = await page.getByText('512,345,678').evaluateAll((numbers) =>
    numbers.map((each) => {
      const range = document.createRange();
      range.selectNodeContents(each.firstChild!);
      return range.getClientRects().length;
    }),
  );
  expect(pieces).toEqual([1, 1]);
  expect(await overflow(page)).toBe(0);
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

// Seven ideas close together and one on its own, each of 60 characters, which is the most a slide takes.
const crowd = ideas(
  ...[
    [860, 140],
    [880, 120],
    [880, 120],
    [900, 100],
    [830, 160],
    [940, 60],
    [800, 120],
    [200, 800],
  ].map(([x, y], i) => ({ text: `${i + 1} ${'Review rota '.repeat(5)}`.slice(0, 60), x, y })),
);
// Six ideas, three of them within a tenth of each other.
const cluster = ideas(
  { text: 'Delete flaky tests', x: 480, y: 520 },
  { text: 'Review rota each week', x: 520, y: 480 },
  { text: 'Pair on reviews', x: 550, y: 550 },
  { text: 'Feature flags', x: 150, y: 850 },
  { text: 'Trunk only', x: 800, y: 700 },
  { text: 'Rewrite', x: 900, y: 150 },
);

// A card as the page draws it, with the grid's ideas as its answers.
const card = (answers: Of<'grid'>) => (
  <div className="p-4">
    <QuestionCard
      question={{
        id: 'q1',
        quick: false,
        slide: 3,
        slideId: null,
        deleted: false,
        edited: false,
        rounds: [{ ...grid.round, answers }],
      }}
      joined={42}
      {...shared}
      comparing={false}
      compared={{}}
    />
  </div>
);

// What is wrong with the drawing, by the drawn boxes: a dot that covers a dot or a true spot, and anything outside
// the frame or the card.
const faults = (page: Page) =>
  page.getByTestId(IDS.grid).evaluate((root) => {
    const boxes = (selector: string) =>
      [...root.querySelectorAll(selector)].map((each) => each.getBoundingClientRect());
    const discs = boxes('[data-disc]');
    const spots = boxes('[data-spot]');
    const frame = boxes('[data-frame]')[0];
    const edge = root.closest('article')!.getBoundingClientRect();
    const middle = (box: DOMRect) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    const apart = (a: DOMRect, b: DOMRect) =>
      Math.hypot(middle(a).x - middle(b).x, middle(a).y - middle(b).y);
    const outside = (box: DOMRect, of: DOMRect) =>
      box.left < of.left || box.right > of.right || box.top < of.top || box.bottom > of.bottom;
    return [
      ...discs.flatMap((a, i) =>
        discs
          .slice(i + 1)
          .filter((b) => apart(a, b) < a.width)
          .map(() => `dot ${i + 1} covers another`),
      ),
      ...discs.flatMap((disc, i) =>
        spots
          .filter((spot) => apart(disc, spot) < (disc.width + spot.width) / 2)
          .map(() => `dot ${i + 1} covers a true spot`),
      ),
      ...[...discs, ...spots].filter((box) => outside(box, frame)).map(() => 'outside the frame'),
      ...boxes('li, p')
        .filter((box) => outside(box, edge))
        .map(() => 'outside the card'),
    ];
  });

for (const [size, font] of [
  [1280, 16],
  [720, 16],
  [360, 16],
  [320, 16],
  [360, 32],
  [320, 32],
] as const) {
  for (const [name, answers] of [
    ['eight close ideas', crowd],
    ['a cluster of six', cluster],
  ] as const) {
    test(`keeps every number and spot of ${name} in sight at ${size} px, ${font} px text`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width: size, height: 900 });
      await page.addStyleTag({ content: `:root { font-size: ${font}px }` });

      await mount(card(answers));

      const count = answers.items.length;
      await expect(page.getByTestId(IDS.gridDot)).toHaveCount(count);
      await expect(page.getByTestId(IDS.gridItem)).toHaveCount(count);
      // Up to 720 px every idea of the cluster has to move off its spot, which is then marked. Wider, some have room.
      if (size <= 720) {
        const moved = name === 'eight close ideas' ? 7 : 3;
        await expect(page.locator('[data-spot]')).toHaveCount(moved);
      }
      await expect.poll(() => faults(page)).toEqual([]);
      expect(await overflow(page)).toBe(0);
    });
  }
}

test('Grid_WhenTwoIdeasShareAPlace_ShouldNameBoth', async ({ mount, page }) => {
  await mount(
    <Grid
      {...shared}
      round={grid.round}
      answers={ideas(
        { text: 'Smaller changes', x: 880, y: 120 },
        { text: 'Review rota', x: 880, y: 120 },
      )}
    />,
  );

  await expect(page.getByTestId(IDS.gridDot)).toHaveText(['1', '2']);
  const place =
    '88 of 100 from Little effort to Lots of effort, 12 of 100 from Small payoff to Big payoff';
  const items = page.getByTestId(IDS.gridItem);
  await expect(items).toHaveText([`1. Smaller changes: ${place}`, `2. Review rota: ${place}`]);
  await expect(items.first()).toBeVisible();
  await expect(items.last()).toBeVisible();
});

test('draws a dot where its idea is, from the bottom, with no line to it', async ({
  mount,
  page,
}) => {
  await mount(
    <Grid
      {...shared}
      round={grid.round}
      answers={ideas({ text: 'Near', x: 200, y: 800 }, { text: 'Far', x: 900, y: 200 })}
    />,
  );

  const dots = page.getByTestId(IDS.gridDot);
  const near = (await dots.first().boundingBox())!;
  const far = (await dots.last().boundingBox())!;
  expect(near.x).toBeLessThan(far.x);
  expect(near.y).toBeLessThan(far.y);
  await expect(page.locator('[data-spot]')).toHaveCount(0);
});

test('doesn’t draw an idea nobody placed, and names it last, as not placed', async ({
  mount,
  page,
}) => {
  await mount(
    <Grid
      {...shared}
      round={grid.round}
      answers={ideas({ text: 'Rewrite', x: null, y: null }, { text: 'Placed', x: 100, y: 100 })}
    />,
  );

  await expect(page.getByTestId(IDS.gridDot)).toHaveText(['2']);
  await expect(page.getByTestId(IDS.gridItem).first()).toContainText('2. Placed: 10 of 100');
  await expect(page.getByTestId(IDS.gridItem).last()).toHaveText('1. Rewrite: not placed');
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

    await mount(card(answers));

    await expect(page.getByTestId(IDS.gridItem)).toHaveCount(3);
    await expect.poll(() => faults(page)).toEqual([]);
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

test('draws one pin beside a spot of 300 large enough to see, with a dark and a light rim', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await picture(page, 600, 300);
  const dots: Of<'pin'>['dots'] = [
    [300, 500, 300],
    [700, 500, 1],
  ];

  await mount(<Pin {...shared} round={pin.round} answers={{ ...pin.answers, dots }} />);

  const one = page.getByTestId(IDS.pinDot).last();
  expect((await one.boundingBox())!.width).toBeGreaterThanOrEqual(10);
  // A white rim against a dark picture and a dark one outside it against a light picture: either is at least 3 to 1
  // against any grey.
  await expect(one).toHaveCSS('border-top-color', 'rgb(255, 255, 255)');
  await expect(one).toHaveCSS('box-shadow', /rgb\(27, 34, 48\) 0px 0px 0px 1px/);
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
        <Grid {...shared} round={grid.round} answers={cluster} />
        <Pin {...shared} {...pin} />
      </div>,
    );
    await expect(page.getByTestId(IDS.pin).locator('img')).toHaveJSProperty('complete', true);

    await expect(cards).toHaveScreenshot(`place-kinds-${width}.png`);
  });
}
