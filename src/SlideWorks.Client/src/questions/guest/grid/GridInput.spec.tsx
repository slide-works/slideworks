import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { questionActivity, questionGuestView } from '../../../test-support/fixtures/questionStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import { PLACE_PAD_TEST_IDS as PAD } from '../pad/testIds';
import { QUESTION_CARD_TEST_IDS as CARD } from '../testIds';
import { GridBody } from './GridBody';
import { GRID_INPUT_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('grid');
const [fast, deploy, guide, dark] = open.options;
const choosing: GuestPollView = { activity: open, mine: null, tally: null, joinedLate: false };
const sentView = questionGuestView('grid');
const withIdeas = (options: string[]): PollActivity => ({ ...open, options });

// The guest page with a grid on screen, over the stub routes and hub.
async function guestPage(page: Page, mount: Mount, poll: GuestPollView, lang?: string) {
  const view = guestView('live');
  const state = { ...view.state, activity: poll.activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913', lang } });
  await expect(page.getByTestId(PAD.box)).toBeVisible();
  return Object.assign(api, { hub });
}

type Body = Partial<Parameters<typeof GridBody>[0]>;

// The input alone, with the draft held still.
const body = (more: Body = {}) => (
  <GridBody
    ask={open.ask as Parameters<typeof GridBody>[0]['ask']}
    texts={open.options}
    draft={open.options.flatMap(() => [null, null])}
    onChange={() => {}}
    locked={false}
    sent={false}
    room={null}
    answer={null}
    guess={null}
    {...more}
  />
);

const id = (page: Page, testId: string) => page.getByTestId(testId);
const marks = (page: Page) => id(page, IDS.mark);
const current = (page: Page) => page.locator(`[data-testid="${IDS.mark}"][aria-current]`);
const sliders = (page: Page) => id(page, PAD.root).getByRole('slider');

// The viewport point at a share of the pad's width and height, from its top left.
async function at(page: Page, x: number, y: number) {
  await id(page, PAD.box).scrollIntoViewIfNeeded();
  const box = (await id(page, PAD.box).boundingBox())!;
  return [box.x + box.width * x, box.y + box.height * y] as const;
}
// A tap with a finger.
const tap = async (page: Page, x: number, y: number) =>
  page.touchscreen.tap(...(await at(page, x, y)));

async function finger(page: Page) {
  const touch = await page.context().newCDPSession(page);
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    ...points: (readonly [number, number])[]
  ) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], i) => ({ x, y, id: i })),
    });
}

async function expectIdea(page: Page, n: number, text: string, total = 4) {
  await expect(id(page, IDS.number)).toHaveText(String(n));
  await expect(id(page, IDS.idea)).toHaveText(text);
  await expect(id(page, IDS.count)).toHaveText(`${n} of ${total}`);
}

// Where each mark's middle is, as a share of the pad out of 100, from the left and from the bottom.
async function spots(page: Page) {
  const box = (await id(page, PAD.box).boundingBox())!;
  return marks(page).evaluateAll(
    (nodes, pad) =>
      nodes.map((node) => {
        const mark = node.getBoundingClientRect();
        return [
          Math.round(((mark.x + mark.width / 2 - pad.x) / pad.width) * 100),
          Math.round(((pad.y + pad.height - mark.y - mark.height / 2) / pad.height) * 100),
        ];
      }),
    box,
  );
}

// Within one in 100 of what was tapped, as the pad's outermost pixel already counts as the end.
function expectNear(got: readonly number[], want: readonly number[], by: number) {
  expect(got).toHaveLength(want.length);
  got.forEach((value, i) => expect(Math.abs(value - want[i]!)).toBeLessThanOrEqual(by));
}

test('goes to the next idea after each placement', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  await expectIdea(page, 1, fast!);
  await expect(id(page, IDS.announce)).toHaveText('');

  await tap(page, 0.2, 0.2);
  await expectIdea(page, 2, deploy!);
  await expect(id(page, IDS.announce)).toHaveText(`2 of 4 ${deploy}`);
  await expect(id(page, CARD.progress)).toHaveText('1 of 4 placed');

  // A drag places when the finger is let go, not on the way.
  const send = await finger(page);
  await send('touchStart', await at(page, 0.5, 0.5));
  await send('touchMove', await at(page, 0.7, 0.3));
  await expect(marks(page)).toHaveCount(2);
  await expectIdea(page, 2, deploy!);
  await send('touchEnd');
  await expectIdea(page, 3, guide!);

  // It skips the placed ones, round to the first without a place.
  await id(page, IDS.next).click();
  await tap(page, 0.3, 0.8);
  await expectIdea(page, 3, guide!);
  await tap(page, 0.8, 0.8);

  // With every idea placed it stays.
  await expectIdea(page, 3, guide!);
  await expect(marks(page)).toHaveCount(4);
  await tap(page, 0.6, 0.6);
  await expectIdea(page, 3, guide!);
  await expect(id(page, CARD.progress)).toHaveText('4 of 4 placed');
});

test('sends x and y for each idea, with y from the bottom', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  const want = [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.9, 0.9],
  ] as const;
  for (const [i, [x, y]] of want.entries()) {
    await tap(page, x, y);
    await expect(marks(page)).toHaveCount(i + 1);
  }
  expectNear(
    (await spots(page)).flat(),
    want.flatMap(([x, y]) => [x * 100, 100 - y * 100]),
    1,
  );

  await id(page, CARD.send).click();
  await expect(id(page, CARD.sent)).toBeVisible();

  expect(api.questionAnswers).toHaveLength(1);
  expectNear(
    api.questionAnswers[0]!.values,
    want.flatMap(([x, y]) => [x * 1000, 1000 - y * 1000]),
    10,
  );
});

test('goes back and moves an idea already placed', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  await tap(page, 0.2, 0.2);
  await expectIdea(page, 2, deploy!);
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', 'Not placed yet');

  await id(page, IDS.previous).click();

  await expectIdea(page, 1, fast!);
  await expect(id(page, IDS.announce)).toHaveText(`1 of 4 ${fast}`);
  await expect(current(page)).toHaveText('1');
  await tap(page, 0.6, 0.4);
  // Idea 2 has no place, so it goes on to it.
  await expectIdea(page, 2, deploy!);
  await expect(marks(page)).toHaveCount(1);
  expectNear((await spots(page))[0]!, [60, 60], 1);

  // Any idea, placed or not, and no further than the ends.
  await id(page, IDS.next).click();
  await id(page, IDS.next).click();
  await expectIdea(page, 4, dark!);
  await expect(id(page, IDS.next)).toHaveAttribute('aria-disabled', 'true');
  await id(page, IDS.next).click({ force: true });
  await expectIdea(page, 4, dark!);
});

test('places every idea with the keyboard', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  const [across, up] = [sliders(page).nth(0), sliders(page).nth(1)];
  await expect(across).toHaveAccessibleName('From Easy to Hard');
  await expect(up).toHaveAccessibleName('From Small gain to Big gain');

  for (let idea = 0; idea < 4; idea++) {
    await expectIdea(page, idea + 1, open.options[idea]!);
    await across.focus();
    // The first key places it in the middle, and the idea stays.
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < idea; i++) await page.keyboard.press('PageUp');
    await up.focus();
    await page.keyboard.press('PageDown');
    await expect(across).toHaveAttribute('aria-valuetext', `${50 + 10 * idea} of 100`);
    await expect(up).toHaveAttribute('aria-valuetext', '40 of 100');
    await expectIdea(page, idea + 1, open.options[idea]!);
    if (idea === 3) break;
    await id(page, IDS.next).focus();
    await page.keyboard.press('Enter');
    await expect(id(page, IDS.next)).toBeFocused();
  }

  await id(page, CARD.send).focus();
  await page.keyboard.press('Enter');
  await expect(id(page, CARD.sent)).toBeVisible();
  expect(api.questionAnswers[0]!.values).toEqual([500, 400, 600, 400, 700, 400, 800, 400]);
});

test('shows every idea alike once sent, and starts at the first on a change', async ({
  mount,
  page,
}) => {
  // The sent answer arrives after the input is up, with an empty draft.
  await guestPage(page, mount, sentView);

  await expect(id(page, IDS.yours)).toHaveText('Your ideas');
  await expect(marks(page)).toHaveCount(4);
  await expect(current(page)).toHaveCount(0);
  // The sliders stand for the first idea, which is named over the pad.
  await expectIdea(page, 1, fast!);
  const values = sentView.mine!.values!;
  const said = (value: number) => `${Math.round(value / 10)} of 100`;
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', said(values[0]!));
  await expect(sliders(page).nth(1)).toHaveAttribute('aria-valuetext', said(values[1]!));
  // Each mark says where its idea is.
  await expect(marks(page).nth(1)).toHaveAccessibleName(
    `${deploy}: ${Math.round(values[2]! / 10)} of 100 from Easy to Hard, ${Math.round(values[3]! / 10)} of 100 from Small gain to Big gain`,
  );
  // Every idea can be read.
  await id(page, IDS.next).click();
  await expectIdea(page, 2, deploy!);
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', said(values[2]!));
  await expect(current(page)).toHaveCount(0);
  await id(page, IDS.previous).click();
  const before = await id(page, PAD.box).boundingBox();

  await id(page, CARD.change).click();

  await expectIdea(page, 1, fast!);
  await expect(current(page)).toHaveText('1');
  await expect(marks(page)).toHaveCount(4);
  await expect(id(page, IDS.yours)).toHaveCount(0);
  expect((await id(page, PAD.box).boundingBox())!.width).toBe(before!.width);
});

test('goes back to the first idea when it is sent', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  for (const x of [0.2, 0.4, 0.6, 0.8]) await tap(page, x, x);
  await expectIdea(page, 4, dark!);

  await id(page, CARD.send).click();
  await expect(id(page, IDS.yours)).toBeVisible();
  await expect(id(page, IDS.announce)).toHaveText('');
  await id(page, CARD.change).click();

  await expectIdea(page, 1, fast!);
});

test('puts the current mark on top of another at the same spot', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  await tap(page, 0.5, 0.5);
  await tap(page, 0.5, 0.5);
  await id(page, IDS.previous).click();
  await id(page, IDS.previous).click();
  await expectIdea(page, 1, fast!);
  await expect(marks(page)).toHaveCount(2);

  const onTop = async () =>
    page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.textContent,
      [...(await at(page, 0.5, 0.5))],
    );
  await expect.poll(onTop).toBe('1');
  await id(page, IDS.next).click();
  await expect.poll(onTop).toBe('2');
  const sizes = await marks(page).evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().width),
  );
  expect(sizes[1]).toBeGreaterThan(sizes[0]!);
});

test('places a single idea and stays on it', async ({ mount, page }) => {
  await guestPage(page, mount, { ...choosing, activity: withIdeas([fast!]) });
  await expect(id(page, IDS.previous)).toHaveAttribute('aria-disabled', 'true');
  await expect(id(page, IDS.next)).toHaveAttribute('aria-disabled', 'true');

  await tap(page, 0.3, 0.3);

  await expectIdea(page, 1, fast!, 1);
  await expect(marks(page)).toHaveCount(1);
  await expect(id(page, CARD.send)).toBeEnabled();
});

test('takes eight ideas without moving the pad', async ({ mount, page }) => {
  const eight = Array.from({ length: 8 }, (_, i) =>
    i % 2 ? `${i + 1} Make the slowest tests run fast enough that nobody skips` : `Idea ${i + 1}`,
  );
  await guestPage(page, mount, { ...choosing, activity: withIdeas(eight) });
  const top = () =>
    id(page, IDS.input).evaluate(
      (input, box) =>
        input.querySelector(box)!.getBoundingClientRect().y - input.getBoundingClientRect().y,
      `[data-testid="${PAD.box}"]`,
    );
  const before = await top();

  for (let i = 0; i < 8; i++) {
    await expectIdea(page, i + 1, eight[i]!, 8);
    expect(await top()).toBe(before);
    await tap(page, 0.1 + i / 10, 0.5);
    await expect(marks(page)).toHaveCount(i + 1);
  }

  await expect(id(page, CARD.progress)).toHaveText('8 of 8 placed');
});

test('stays on the idea when a touch is cancelled', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  const send = await finger(page);

  await send('touchStart', await at(page, 0.5, 0.5));
  await expect(marks(page)).toHaveCount(1);
  await send('touchCancel');

  await expect(marks(page)).toHaveCount(0);
  await expectIdea(page, 1, fast!);
  await expect(id(page, CARD.progress)).toHaveText('0 of 4 placed');
});

test('scrolls the card from a label and places nothing', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await guestPage(page, mount, choosing);
  const scroll = id(page, CARD.scroll);
  await id(page, IDS.bottom).scrollIntoViewIfNeeded();
  const before = await scroll.evaluate((el) => el.scrollTop);
  const label = (await id(page, IDS.bottom).boundingBox())!;
  const [x, y] = [label.x + label.width / 2, label.y + label.height / 2];

  const send = await finger(page);
  await send('touchStart', [x, y]);
  for (let step = 1; step <= 10; step++) await send('touchMove', [x, y - step * 12]);
  await send('touchEnd');

  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
  await expect(marks(page)).toHaveCount(0);
});

test('lets a closed grid be read idea by idea', async ({ mount, page }) => {
  const sent: unknown[] = [];
  await mount(
    body({
      draft: [100, 200, null, null, null, null, null, null],
      locked: true,
      onChange: (draft) => sent.push(draft),
    }),
  );
  await expect(marks(page)).toHaveCount(1);

  await id(page, IDS.next).click();
  await tap(page, 0.5, 0.5);

  await expectIdea(page, 2, deploy!);
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', 'Not placed yet');
  expect(sent).toEqual([]);
});

test('copes with fewer ideas than the one it was on', async ({ mount, page }) => {
  const component = await mount(body());
  for (let i = 0; i < 3; i++) await id(page, IDS.next).click();
  await expectIdea(page, 4, dark!);

  await component.update(body({ texts: ['One', 'Two'], draft: [], locked: true }));

  await expectIdea(page, 2, 'Two', 2);
});

// Changing a sent answer, on idea 3 with the focus on Next.
async function changingAtIdea3(page: Page, mount: Mount) {
  const api = await guestPage(page, mount, sentView);
  await expect.poll(() => api.hub.audienceJoins.length).toBe(1);
  await id(page, CARD.change).click();
  await id(page, IDS.next).click();
  await id(page, IDS.next).click();
  await expectIdea(page, 3, guide!);
  await expect(id(page, IDS.next)).toBeFocused();
  return api;
}

test('keeps the focus and the idea when the question closes', async ({ mount, page }) => {
  const api = await changingAtIdea3(page, mount);
  const closed: PollActivity = { ...open, phase: 'closed' };
  api.setView({ ...sentView, activity: closed });

  api.hub.pushActivity(closed);

  await expect(id(page, IDS.yours)).toBeVisible();
  await expect(current(page)).toHaveCount(0);
  await expectIdea(page, 3, guide!);
  await expect(id(page, IDS.next)).toBeFocused();
});

test('keeps the focus and the idea through a reconnect', async ({ mount, page }) => {
  const api = await changingAtIdea3(page, mount);
  api.queueGet({ hold: true });
  // A slow join makes the card read a second time, so count from here.
  const reads = api.gets;

  api.hub.drop();

  await expect.poll(() => api.gets).toBe(reads + 1);
  await expect(id(page, IDS.yours)).toBeVisible();
  await expect(id(page, IDS.next)).toBeFocused();
  await expectIdea(page, 3, guide!);
  await api.release();
  await expect(id(page, IDS.yours)).toHaveCount(0);
  await expect(id(page, IDS.next)).toBeFocused();
  await expectIdea(page, 3, guide!);
  await expect(current(page)).toHaveText('3');
});

test('takes a draft cleared after a refused send', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  for (const x of [0.2, 0.4, 0.6, 0.8]) await tap(page, x, x);
  await expect(marks(page)).toHaveCount(4);
  api.queueAnswer({ status: 409, json: { error: 'stale', current: choosing } });
  await id(page, CARD.send).click();
  await expect(id(page, CARD.sendIt)).toBeVisible();

  await id(page, CARD.clear).click();

  await expect(marks(page)).toHaveCount(0);
  await expectIdea(page, 4, dark!);
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', 'Not placed yet');
  await expect(id(page, CARD.progress)).toHaveText('0 of 4 placed');
  await tap(page, 0.5, 0.5);
  await expectIdea(page, 1, fast!);
  await expect(marks(page)).toHaveText(['4']);
});

for (const [width, height] of [
  [390, 844],
  [360, 740],
  [360, 640],
] as const) {
  test(`shows the next idea’s words with the whole pad, ${width} x ${height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await guestPage(page, mount, choosing);
    await page.evaluate(() => document.fonts.ready);
    // The pad's lower edge at the card's.
    await id(page, CARD.scroll).evaluate((card, surface) => {
      card.scrollIntoView({ block: 'end' });
      const pad = card.querySelector(surface)!;
      card.scrollTop += pad.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom;
    }, `[data-testid="${PAD.surface}"]`);
    const rect = async (testId: string) => (await id(page, testId).boundingBox())!;
    const before = await rect(PAD.surface);

    await tap(page, 0.5, 0.5);

    await expectIdea(page, 2, deploy!);
    await expect(id(page, IDS.idea)).toBeInViewport({ ratio: 1 });
    await expect(id(page, IDS.count)).toBeInViewport({ ratio: 1 });
    await expect(id(page, PAD.surface)).toBeInViewport({ ratio: 0.99 });
    const [card, words, pad] = [
      await rect(CARD.scroll),
      await rect(IDS.words),
      await rect(PAD.surface),
    ];
    expect(pad).toEqual(before);
    expect(words.y).toBeGreaterThanOrEqual(card.y - 0.5);
    expect(words.y + words.height).toBeLessThanOrEqual(pad.y + 0.5);
    expect(pad.y + pad.height).toBeLessThanOrEqual(card.y + card.height + 0.5);
    // Narrower where the card is short, and never too small for a thumb.
    expect(pad.width).toBeGreaterThanOrEqual(176);
    expect(pad.width).toBeLessThanOrEqual(240);
  });
}

test('draws the words over the marks they stick above', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await guestPage(page, mount, choosing);
  await tap(page, 0.5, 0.99);
  await expect(marks(page)).toHaveCount(1);
  await id(page, IDS.previous).click();
  // The mark at the pad's top edge, half under the words.
  await id(page, CARD.scroll).evaluate((card, mark) => {
    card.scrollIntoView({ block: 'end' });
    const at = card.querySelector(mark)!.getBoundingClientRect();
    card.scrollTop += at.y + at.height / 2 - card.getBoundingClientRect().y - 20;
  }, `[data-testid="${IDS.mark}"]`);
  const words = (await id(page, IDS.words).boundingBox())!;
  const mark = (await marks(page).boundingBox())!;
  expect(mark.y).toBeLessThan(words.y + words.height);

  const hit = await page.evaluate(
    ([x, y, testId]) =>
      !!document.elementFromPoint(x as number, y as number)?.closest(`[data-testid="${testId}"]`),
    [mark.x + mark.width / 2, mark.y + 2, IDS.words],
  );

  expect(hit).toBe(true);
});

test('covers no label with a mark at the pad’s edge', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  await tap(page, 0.5, 0.995);
  await tap(page, 0.5, 0.005);
  await id(page, IDS.previous).click();
  await id(page, IDS.previous).click();
  await expectIdea(page, 1, fast!);

  for (const [label, mark, below] of [
    [IDS.bottom, 0, true],
    [IDS.top, 1, false],
  ] as const) {
    const text = (await id(page, label).boundingBox())!;
    const disc = (await marks(page).nth(mark).boundingBox())!;
    // The current mark has a 2 px outline past its box.
    if (below) expect(disc.y + disc.height + 2).toBeLessThanOrEqual(text.y);
    else expect(text.y + text.height).toBeLessThanOrEqual(disc.y);
  }
});

// Labels of 24 characters of German.
const german: PollActivity = {
  ...open,
  options: ['Bereitstellungsautomatik', 'Einarbeitungsunterlagen', 'Dunkles Farbschema', 'Tests'],
  ask: {
    type: 'grid',
    x: ['Geringer Arbeitsaufwand!', 'Gewaltiger Zeitaufwand!!'],
    y: ['Kaum spürbarer Mehrwert!', 'Außerordentlicher Nutzen'],
  },
};
const ends = [IDS.top, IDS.bottom, IDS.left, IDS.right];

for (const font of ['100%', '200%']) {
  test(`fits long German labels at 320 px with text at ${font}`, async ({ mount, page }) => {
    const ask = german.ask as { x: string[]; y: string[] };
    expect([...ask.x, ...ask.y].map((label) => label.length)).toEqual([24, 24, 24, 24]);
    await page.setViewportSize({ width: 320, height: 640 });
    await guestPage(page, mount, { ...choosing, activity: german }, 'de');
    await page.addStyleTag({ content: `html { font-size: ${font} }` });
    await page.evaluate(() => document.fonts.ready);
    await tap(page, 0.02, 0.98);
    // The second idea is one long word.
    await expect(id(page, IDS.idea)).toHaveText('Einarbeitungsunterlagen');

    // Nothing is cut off at a side of the card, and nothing scrolls sideways.
    const card = (await id(page, CARD.card).boundingBox())!;
    for (const testId of [...ends, IDS.input, IDS.previous, IDS.next, PAD.box]) {
      const box = (await id(page, testId).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
    }
    for (const testId of ends) {
      const spill = await id(page, testId).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(spill).toBe(0);
    }
    expect(await id(page, CARD.scroll).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const testId of [IDS.previous, IDS.next]) {
      const box = (await id(page, testId).boundingBox())!;
      expect([box.width, box.height]).toEqual([44, 44]);
    }

    // The idea's words keep most of the card's width.
    expect((await id(page, IDS.idea).boundingBox())!.width).toBeGreaterThan(card.width / 2);

    // At large text nothing sticks.
    const position = await id(page, IDS.words).evaluate((el) => getComputedStyle(el).position);
    expect(position).toBe(font === '100%' ? 'sticky' : 'static');

    // The two ends of x stand side by side, and in one column with large text.
    const [left, right] = [
      (await id(page, IDS.left).boundingBox())!,
      (await id(page, IDS.right).boundingBox())!,
    ];
    if (font === '100%') {
      expect(right.y).toBe(left.y);
      // No word is cut in two: each label's longest word fits on a line of its own.
      const cut = await id(page, CARD.card).evaluate(
        (root, testIds) => {
          const ruler = document.createElement('canvas').getContext('2d')!;
          return testIds.flatMap((testId) => {
            const words = root.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
            ruler.font = getComputedStyle(words).font;
            return words
              .textContent!.split(' ')
              .filter((word) => ruler.measureText(word).width > words.clientWidth);
          });
        },
        [...ends, IDS.idea],
      );
      expect(cut).toEqual([]);
    } else {
      expect(right.y).toBeGreaterThan(left.y);
    }
  });
}

test('screenshot: grid input part done', async ({ mount, page }) => {
  // Tall enough for the whole card under the slide.
  await page.setViewportSize({ width: 320, height: 1400 });
  await guestPage(page, mount, choosing);
  await tap(page, 0.28, 0.2);
  await tap(page, 0.6, 0.32);
  await expectIdea(page, 3, guide!);
  await expect(id(page, CARD.card)).toHaveScreenshot('grid-input-part-done.png');
});

test('screenshot: grid input all placed and sent', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 1400 });
  await guestPage(page, mount, sentView);
  await expect(marks(page)).toHaveCount(4);
  await expect(id(page, IDS.yours)).toBeVisible();
  await expect(id(page, CARD.card)).toHaveScreenshot('grid-input-sent.png');
});
