import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { questionActivity, questionGuestView } from '../../../test-support/fixtures/questionStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import type { PinAsk } from '../../types';
import { PLACE_PAD_TEST_IDS as PAD } from '../pad/testIds';
import { QUESTION_CARD_TEST_IDS as CARD } from '../testIds';
import { PinBody } from './PinBody';
import { PIN_INPUT_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('pin');
const choosing: GuestPollView = { activity: open, mine: null, tally: null, joinedLate: false };
const sentView = questionGuestView('pin');

// Made-up pictures of each shape, as SVG with a size of their own.
const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
const plan = (width: number, height: number, paper = '#e8edf5', ink = '#64748b') =>
  svg(
    width,
    height,
    `<rect width="${width}" height="${height}" fill="${paper}"/>` +
      [0.1, 0.4, 0.7]
        .map(
          (at) =>
            `<rect x="${width * at}" y="${height * 0.2}" width="${width * 0.2}" height="${height * 0.6}" fill="none" stroke="${ink}" stroke-width="${Math.min(width, height) / 40}"/>`,
        )
        .join(''),
  );
const PICTURES = {
  design: plan(1000, 560),
  wide: plan(1000, 100),
  tall: plan(400, 1000),
  tiny: plan(16, 12),
  dark: plan(1000, 560, '#0b1020', '#475569'),
  white: plan(1000, 560, '#fff', '#e2e8f0'),
};
type Picture = keyof typeof PICTURES;

// Answers every picture with this one. With hold, not before release(); with null, as a missing file.
async function stubPicture(page: Page, picture: Picture | null, { hold = false } = {}) {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/api/images/*', async (route) => {
    if (hold) await held;
    await (picture === null
      ? route.fulfill({ status: 404 })
      : route.fulfill({ body: PICTURES[picture], contentType: 'image/svg+xml' }));
  });
  return () => release();
}

const id = (page: Page, testId: string) => page.getByTestId(testId);
const pin = (page: Page) => id(page, IDS.pin);
const sliders = (page: Page) => id(page, PAD.root).getByRole('slider');
const rect = async (page: Page, testId: string) => (await id(page, testId).boundingBox())!;

async function loaded(page: Page) {
  await expect(id(page, PAD.surface)).toHaveAttribute('aria-disabled', 'false');
}

// The guest page with a pin question on screen, over the stub routes and hub.
async function guestPage(
  page: Page,
  mount: Mount,
  poll: GuestPollView,
  {
    picture = 'design' as Picture | null,
    hold = false,
    lang = undefined as string | undefined,
  } = {},
) {
  const view = guestView('live');
  const state = { ...view.state, activity: poll.activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub });
  const showPicture = await stubPicture(page, picture, { hold });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913', lang } });
  await expect(id(page, PAD.box)).toBeVisible();
  if (!hold && picture !== null) await expect(id(page, IDS.picture)).toHaveCSS('opacity', '1');
  await page.evaluate(() => document.fonts.ready);
  return Object.assign(api, { hub, showPicture });
}

// The viewport point at a share of the picture's width and height, from its top left.
async function at(page: Page, x: number, y: number) {
  await id(page, PAD.box).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = await rect(page, PAD.box);
  return [box.x + box.width * x, box.y + box.height * y] as const;
}
// A tap with a finger.
const tap = async (page: Page, x: number, y: number) =>
  page.touchscreen.tap(...(await at(page, x, y)));

async function finger(page: Page) {
  const touch = await page.context().newCDPSession(page);
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    point?: readonly [number, number],
  ) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: point ? [{ x: point[0], y: point[1], id: 0 }] : [],
    });
}

// Where the pin's tip is, as shares of the picture out of 1000. The tip is at the foot of a pin, the head of a flipped.
async function tip(page: Page) {
  const box = await rect(page, PAD.box);
  const mark = await rect(page, IDS.pin);
  const flipped = (await pin(page).getAttribute('data-flipped')) !== null;
  return [
    ((mark.x + mark.width / 2 - box.x) / box.width) * 1000,
    ((mark.y + (flipped ? 0 : mark.height) - box.y) / box.height) * 1000,
  ] as const;
}

// The pin lies inside the card, on every side.
async function expectWhole(page: Page) {
  const card = await rect(page, CARD.card);
  const mark = await rect(page, IDS.pin);
  expect(mark.x).toBeGreaterThanOrEqual(card.x);
  expect(mark.x + mark.width).toBeLessThanOrEqual(card.x + card.width);
  expect(mark.y).toBeGreaterThanOrEqual(card.y);
  expect(mark.y + mark.height).toBeLessThanOrEqual(card.y + card.height);
}

for (const [picture, shape] of [
  ['design', 1000 / 560],
  ['wide', 10],
  ['tall', 0.4],
  ['tiny', 4 / 3],
] as const) {
  test(`sends where the picture was tapped, whatever its shape: ${picture}`, async ({
    mount,
    page,
  }) => {
    const api = await guestPage(page, mount, choosing, { picture });
    const box = await rect(page, PAD.box);
    expect(box.width / box.height).toBeCloseTo(shape, 1);
    expect(box.width).toBeLessThanOrEqual(240);
    expect(box.height).toBeLessThanOrEqual(320);

    // Each corner, then a spot of its own.
    for (const [x, y] of [
      // A pixel or so in from each corner: a touch is at a whole pixel.
      [0.006, 0.05],
      [0.994, 0.05],
      [0.006, 0.95],
      [0.994, 0.95],
      [0.25, 0.75],
    ] as const) {
      await tap(page, x, y);
      await expect.poll(async () => Math.abs((await tip(page))[0] - x * 1000)).toBeLessThan(15);
      expect(Math.abs((await tip(page))[1] - y * 1000)).toBeLessThan(45);
      await expectWhole(page);
    }
    await id(page, CARD.send).click();
    await expect(id(page, CARD.sent)).toBeVisible();

    expect(api.questionAnswers).toHaveLength(1);
    const [x, y] = api.questionAnswers[0]!.values;
    expect(Math.abs(x! - 250)).toBeLessThanOrEqual(10);
    // Within a pixel or so, which on the flat picture is 45 in 1000.
    expect(Math.abs(y! - 750)).toBeLessThanOrEqual(picture === 'wide' ? 45 : 10);
  });
}

test('moves the pin with a drag and with the sliders', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  const hint = id(page, IDS.hint);
  await expect(hint).toHaveText('Tap the picture to drop your pin.');
  const [across, down] = [sliders(page).nth(0), sliders(page).nth(1)];
  await expect(across).toHaveAccessibleName('Across');
  await expect(down).toHaveAccessibleName('Down');
  await expect(across).toHaveAttribute('aria-valuetext', 'Not placed yet');
  await expect(id(page, PAD.root)).toHaveAccessibleName('Drop your pin');

  const send = await finger(page);
  await send('touchStart', await at(page, 0.2, 0.6));
  await expect(hint).toHaveText('Drag the pin to move it.');
  await send('touchMove', await at(page, 0.7, 0.8));
  await send('touchEnd');
  // Where the finger was let go, to the whole pixel a touch is at.
  await expect(across).toHaveAttribute('aria-valuetext', /^(69|70|71) of 100$/);
  await expect(down).toHaveAttribute('aria-valuetext', /^(79|80|81) of 100$/);
  const dragged = [Number(await across.inputValue()), Number(await down.inputValue())] as const;

  await across.focus();
  await page.keyboard.press('PageDown');
  await down.focus();
  // Down moves the pin down.
  await page.keyboard.press('PageDown');
  await expect(across).toHaveValue(String(dragged[0] - 100));
  await expect(down).toHaveValue(String(dragged[1] + 100));
  const [x, y] = await tip(page);
  expect(Math.abs(x - (dragged[0] - 100))).toBeLessThan(10);
  expect(Math.abs(y - (dragged[1] + 100))).toBeLessThan(10);
  await expect(id(page, CARD.send)).toBeEnabled();
});

test('waits for the picture before it takes a tap', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing, { hold: true });
  const surface = id(page, PAD.surface);
  await expect(surface).toHaveAttribute('aria-disabled', 'true');
  for (const slider of await sliders(page).all())
    await expect(slider).toHaveAttribute('aria-disabled', 'true');
  await tap(page, 0.5, 0.5);
  await expect(pin(page)).toHaveCount(0);
  await id(page, CARD.scroll).evaluate((el) => (el.scrollTop = 0));
  const places = async () => [
    await rect(page, CARD.question),
    await rect(page, IDS.hint),
    await rect(page, PAD.surface),
    await rect(page, CARD.send),
  ];
  const before = await places();

  api.showPicture();

  await loaded(page);
  // The place held is the design's shape, so nothing moves at all for a picture of it.
  expect(await places()).toEqual(before);
  await tap(page, 0.5, 0.5);
  await expect(pin(page)).toHaveCount(1);
});

test('keeps the pin in view at the top edge', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  for (const x of [0.006, 0.5, 0.994]) {
    await tap(page, x, 0.03);
    await expect(pin(page)).toHaveAttribute('data-flipped', 'true');
    await expect.poll(async () => Math.abs((await tip(page))[0] - x * 1000)).toBeLessThan(10);
    await expectWhole(page);
    const [mark, box, hint] = [
      await rect(page, IDS.pin),
      await rect(page, PAD.box),
      await rect(page, IDS.hint),
    ];
    expect(mark.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(mark.y).toBeGreaterThanOrEqual(hint.y + hint.height);
  }
  // Lower down it stands on its tip again, above the finger.
  await tap(page, 0.5, 0.9);
  await expect(pin(page)).not.toHaveAttribute('data-flipped');
});

test('stands the pin over a flat picture without covering the words', async ({ mount, page }) => {
  await guestPage(page, mount, choosing, { picture: 'wide' });
  for (const y of [0.02, 0.98]) {
    await tap(page, 0.5, y);
    await expect(pin(page)).not.toHaveAttribute('data-flipped');
    const [mark, hint] = [await rect(page, IDS.pin), await rect(page, IDS.hint)];
    expect(mark.y).toBeGreaterThanOrEqual(hint.y + hint.height);
  }
});

test('shows the description of a picture that can’t load, and takes the sliders', async ({
  mount,
  page,
}) => {
  const api = await guestPage(page, mount, choosing, { picture: null });
  await expect(id(page, IDS.alt)).toHaveText('A floor plan of an office');
  await expect(id(page, IDS.picture)).toHaveCSS('opacity', '0');
  await loaded(page);
  // Nothing says to tap, and a tap on the empty box places nothing.
  await expect(id(page, IDS.hint)).toBeHidden();
  await tap(page, 0.5, 0.5);
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', 'Not placed yet');
  await expect(pin(page)).toHaveCount(0);

  await sliders(page).nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await id(page, CARD.send).click();

  await expect(id(page, CARD.sent)).toBeVisible();
  expect(api.questionAnswers[0]!.values).toEqual([510, 500]);
});

// The input alone, with the draft held still.
const body = (image: string, onChange: (draft: readonly unknown[]) => void = () => {}) => (
  <PinBody
    ask={{ ...(open.ask as PinAsk), image: { image, alt: 'A plan' } }}
    texts={[]}
    draft={[500, 500]}
    onChange={onChange}
    locked={false}
    sent={false}
    room={null}
    answer={null}
    guess={null}
  />
);

test('waits again when the picture is swapped for another', async ({ mount, page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/api/images/*', async (route) => {
    const second = route.request().url().endsWith('second');
    if (second) await held;
    await route.fulfill({
      body: PICTURES[second ? 'tall' : 'design'],
      contentType: 'image/svg+xml',
    });
  });
  const component = await mount(body('first'));
  await loaded(page);
  await expect(pin(page)).toHaveCount(1);

  await component.update(body('second'));

  // No pin on a shape that belongs to the other picture.
  await expect(id(page, PAD.surface)).toHaveAttribute('aria-disabled', 'true');
  await expect(pin(page)).toHaveCount(0);
  release();
  await loaded(page);
  const box = await rect(page, PAD.box);
  expect(box.width / box.height).toBeCloseTo(0.4, 1);
  await expect(pin(page)).toHaveCount(1);
});

// Pictures that fail until mend(). asked() counts the requests for each, by its name.
async function stubFailing(page: Page) {
  let works = false;
  const requests: string[] = [];
  await page.route('**/api/images/*', async (route) => {
    const name = route.request().url().split('/').pop()!;
    requests.push(name);
    await (works || name === 'second'
      ? route.fulfill({ body: PICTURES.tall, contentType: 'image/svg+xml' })
      : route.fulfill({ status: 404 }));
  });
  // Counted in the page, so a test goes on only once the input has heard of a failure.
  await page.evaluate(() => {
    (window as unknown as { failures: number }).failures = 0;
    document.addEventListener(
      'error',
      () => ((window as unknown as { failures: number }).failures += 1),
      true,
    );
  });
  return {
    asked: (name = 'first') => requests.filter((each) => each === name).length,
    failures: () => page.evaluate(() => (window as unknown as { failures: number }).failures),
    mend: () => (works = true),
  };
}

// Lets React draw what a timer or an event has just set. The fake clock leaves a message channel alone.
const drawn = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => done();
        channel.port2.postMessage(0);
      }),
  );

// Runs the clock and says whether that started a new try, which is a new <img>.
async function triesAgainWithin(page: Page, ms: number) {
  await drawn(page);
  const img = (await id(page, IDS.picture).elementHandle())!;
  await page.clock.runFor(ms);
  await drawn(page);
  return !(await img.evaluate((el) => el.isConnected));
}

// What the spread of the waits is drawn from: a half leaves them as they are.
const drawLots = (page: Page, lot: number) =>
  page.evaluate((lot) => {
    Math.random = () => lot;
  }, lot);

test('asks for a failed picture again, after growing waits', async ({ mount, page }) => {
  await drawLots(page, 0.5);
  await page.clock.install({ time: 0 });
  const images = await stubFailing(page);
  await page.clock.pauseAt(1000);
  await mount(body('first'));

  let asked = 1;
  for (const wait of [2000, 5000, 10000, 30000, 30000]) {
    await expect.poll(images.failures).toBe(asked);
    expect(images.asked()).toBe(asked);
    await expect(id(page, PAD.surface)).toHaveAttribute('aria-disabled', 'false');
    await expect(id(page, IDS.alt)).toHaveText('A plan');
    expect(await triesAgainWithin(page, wait - 1)).toBe(false);
    expect(await triesAgainWithin(page, 1)).toBe(true);
    asked += 1;
  }
  await expect.poll(images.failures).toBe(asked);

  images.mend();
  await page.clock.runFor(30000);

  await expect(id(page, IDS.picture)).toHaveCSS('opacity', '1');
  await expect(id(page, IDS.alt)).toHaveCount(0);
  await expect(id(page, IDS.blank)).toHaveCount(0);
  expect(await triesAgainWithin(page, 120_000)).toBe(false);
  expect(images.asked()).toBe(asked + 1);
});

for (const { lot, wait } of [
  { lot: 0, wait: 1000 },
  { lot: 0.75, wait: 2500 },
]) {
  test(`spreads the phones' tries: the first after ${wait} ms`, async ({ mount, page }) => {
    await drawLots(page, lot);
    await page.clock.install({ time: 0 });
    const images = await stubFailing(page);
    await page.clock.pauseAt(1000);
    await mount(body('first'));
    await expect.poll(images.failures).toBe(1);

    expect(await triesAgainWithin(page, wait - 1)).toBe(false);
    expect(await triesAgainWithin(page, 1)).toBe(true);
  });
}

test('asks at once when back online, and not while the page is hidden', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const images = await stubFailing(page);
  await page.clock.pauseAt(1000);
  await mount(body('first'));
  await expect(id(page, IDS.alt)).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event('online')));

  await expect.poll(images.failures).toBe(2);
  const show = (state: string) =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await show('hidden');
  expect(await triesAgainWithin(page, 120_000)).toBe(false);
  expect(images.asked()).toBe(2);
  images.mend();
  await show('visible');
  await expect.poll(images.asked).toBe(3);
  await expect(id(page, IDS.picture)).toHaveCSS('opacity', '1');
});

for (const leaving of ['the picture is swapped', 'the input goes'] as const) {
  test(`stops asking for a failed picture when ${leaving}`, async ({ mount, page }) => {
    await page.clock.install({ time: 0 });
    const images = await stubFailing(page);
    await page.clock.pauseAt(1000);
    const component = await mount(body('first'));
    await expect(id(page, IDS.alt)).toBeVisible();

    if (leaving === 'the input goes') await component.unmount();
    else {
      await component.update(body('second'));
      await expect(id(page, IDS.picture)).toHaveCSS('opacity', '1');
    }

    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    if (leaving === 'the input goes') await page.clock.runFor(120_000);
    else expect(await triesAgainWithin(page, 120_000)).toBe(false);
    expect(images.asked()).toBe(1);
  });
}

test('keeps a pin placed with the sliders when the picture arrives', async ({ mount, page }) => {
  await page.clock.install();
  await guestPage(page, mount, choosing, { picture: null });
  await expect(id(page, IDS.alt)).toBeVisible();
  await sliders(page).nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('PageUp');
  await expect(sliders(page).nth(0)).toHaveValue('600');
  // Served from now on: the later route wins.
  await stubPicture(page, 'tall');

  await page.clock.runFor(30000);

  await expect(id(page, IDS.picture)).toHaveCSS('opacity', '1');
  await expect(sliders(page).nth(0)).toBeFocused();
  await expect(sliders(page).nth(0)).toHaveValue('600');
  await expect(sliders(page).nth(1)).toHaveValue('500');
  const [x, y] = await tip(page);
  expect(Math.abs(x - 600)).toBeLessThan(10);
  expect(Math.abs(y - 500)).toBeLessThan(10);
  await expect(id(page, IDS.hint)).toHaveText('Drag the pin to move it.');
  await tap(page, 0.2, 0.8);
  await expect(sliders(page).nth(0)).not.toHaveValue('600');
});

for (const [name, poll] of [
  ['closed', { ...choosing, activity: { ...open, phase: 'closed' } as PollActivity }],
  ['sent', sentView],
] as const) {
  test(`says nothing to do while the picture loads on a ${name} question`, async ({
    mount,
    page,
  }) => {
    await guestPage(page, mount, poll, { hold: true });
    await expect(id(page, PAD.surface)).toHaveAttribute('aria-disabled', 'true');
    await expect(id(page, name === 'sent' ? CARD.sent : CARD.noAnswer)).toBeVisible();

    await expect(id(page, IDS.hint)).toBeHidden();
  });
}

for (const [width, height] of [
  [390, 844],
  [360, 740],
  [360, 640],
] as const) {
  for (const picture of ['design', 'tall'] as const) {
    test(`shows the hint with the whole picture, ${picture}, ${width} x ${height}`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await guestPage(page, mount, choosing, { picture });
      // The picture's lower edge at the card's.
      await id(page, CARD.scroll).evaluate((card, surface) => {
        card.scrollIntoView({ block: 'end' });
        const pad = card.querySelector(surface)!;
        card.scrollTop += pad.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom;
      }, `[data-testid="${PAD.surface}"]`);

      await expect(id(page, IDS.hint)).toBeInViewport({ ratio: 1 });
      await expect(id(page, PAD.box)).toBeInViewport({ ratio: 0.99 });
      const [card, hint, box] = [
        await rect(page, CARD.scroll),
        await rect(page, IDS.hint),
        await rect(page, PAD.box),
      ];
      expect(hint.y).toBeGreaterThanOrEqual(card.y - 0.5);
      expect(hint.y + hint.height).toBeLessThanOrEqual(box.y);
      expect(box.y + box.height).toBeLessThanOrEqual(card.y + card.height + 0.5);
    });
  }
}

test('keeps the pin and the focus when the question closes during a drag', async ({
  mount,
  page,
}) => {
  const api = await guestPage(page, mount, choosing);
  const send = await finger(page);
  await sliders(page).nth(0).focus();
  await send('touchStart', await at(page, 0.3, 0.6));
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', '30 of 100');
  await sliders(page).nth(0).focus();
  const closed: PollActivity = { ...open, phase: 'closed' };
  api.setView({ ...choosing, activity: closed });

  api.hub.pushActivity(closed);

  await expect(id(page, PAD.surface)).toHaveAttribute('aria-disabled', 'true');
  await send('touchMove', await at(page, 0.8, 0.6));
  await send('touchEnd');
  await expect(sliders(page).nth(0)).toHaveAttribute('aria-valuetext', '30 of 100');
  await expect(sliders(page).nth(0)).toBeFocused();
  await expect(pin(page)).toHaveCount(1);
  await expect(id(page, IDS.hint)).toBeHidden();
});

test('takes a sent pin again after Change my answer, and holds through a reconnect', async ({
  mount,
  page,
}) => {
  const api = await guestPage(page, mount, sentView);
  await expect.poll(() => api.hub.audienceJoins.length).toBe(1);
  await expect(pin(page)).toHaveCount(1);
  await expect(id(page, PAD.surface)).toHaveAttribute('aria-disabled', 'true');
  await expect(id(page, IDS.hint)).toBeHidden();
  const before = await rect(page, PAD.box);

  await id(page, CARD.change).click();

  await loaded(page);
  await expect(id(page, IDS.hint)).toHaveText('Drag the pin to move it.');
  expect((await rect(page, PAD.box)).width).toBe(before.width);
  await sliders(page).nth(1).focus();
  api.queueGet({ hold: true });
  const reads = api.gets;
  api.hub.drop();
  await expect.poll(() => api.gets).toBe(reads + 1);
  await expect(sliders(page).nth(1)).toBeFocused();
  await expect(pin(page)).toHaveCount(1);
  await api.release();
  await loaded(page);
  await expect(sliders(page).nth(1)).toBeFocused();
});

test('lets a long press neither lift nor select the picture', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  await expect(id(page, IDS.picture)).toHaveAttribute('draggable', 'false');
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    for (const type of ['contextmenu', 'dragstart', 'selectstart'])
      document.addEventListener(type, (event) =>
        seen.push(`${type} ${(event.target as Element).tagName}`),
      );
  });
  const [x, y] = await at(page, 0.5, 0.5);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.tagName, [x, y])).toBe(
    'DIV',
  );

  // A finger held on it places the pin and selects nothing.
  const touch = await page.context().newCDPSession(page);
  const gesture = { x, y, duration: 900, gestureSourceType: 'touch' } as const;
  await touch.send('Input.synthesizeTapGesture', gesture);
  await expect(pin(page)).toHaveCount(1);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');

  // This browser asks for no menu on a long press, so ask as a mouse does: of the pad, never of the picture.
  await page.mouse.click(x, y, { button: 'right' });
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen).toContain('contextmenu DIV');
  expect(seen.filter((each) => each.endsWith('IMG'))).toEqual([]);
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });

  for (const font of ['100%', '200%']) {
    test(`fits German at 320 px with text at ${font}`, async ({ mount, page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await guestPage(page, mount, choosing, { lang: 'de' });
      await page.addStyleTag({ content: `html { font-size: ${font} }` });
      await tap(page, 0.99, 0.03);
      await expect(pin(page)).toHaveCount(1);
      await expect(id(page, IDS.hint)).not.toHaveText('Drag the pin to move it.');
      await expectWhole(page);

      expect(await id(page, CARD.scroll).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      // No word of the hint is wider than its line. The pin may reach past the picture, into the card's own room.
      expect(await id(page, IDS.hint).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      const position = await id(page, IDS.hint).evaluate((el) => getComputedStyle(el).position);
      expect(position).toBe(font === '100%' ? 'sticky' : 'static');
    });
  }
});

for (const [name, picture, draft] of [
  ['no pin', 'design', null],
  ['a pin', 'design', [810, 620]],
  ['a tall picture', 'tall', [500, 20]],
  ['a flat picture', 'wide', [980, 50]],
  ['a tiny picture', 'tiny', [0, 1000]],
  ['a dark picture', 'dark', [300, 500]],
  ['a white picture', 'white', [300, 500]],
] as const) {
  test(`screenshot: pin input, ${name}`, async ({ mount, page }) => {
    // Tall enough for the whole card under the slide.
    await page.setViewportSize({ width: 320, height: 1400 });
    const poll = draft
      ? { ...sentView, mine: { ...sentView.mine!, values: [...draft] } }
      : choosing;
    await guestPage(page, mount, poll, { picture });
    await expect(pin(page)).toHaveCount(draft ? 1 : 0);
    await expect(id(page, CARD.card)).toHaveScreenshot(
      `pin-input-${name.replaceAll(' ', '-')}.png`,
    );
  });
}
