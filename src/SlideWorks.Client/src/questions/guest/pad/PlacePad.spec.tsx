import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import type { PadPoint } from './padPoint';
import { PadHarness, type PadHarnessProps } from './testing/PadHarness';
import { PLACE_PAD_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 600 }, hasTouch: true });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

// Mounts the harness and collects what the pad reports.
async function pad(mount: Mount, page: Page, props: PadHarnessProps = {}) {
  const changes: (PadPoint | null)[] = [];
  const dones: PadPoint[] = [];
  const all: PadHarnessProps = {
    ...props,
    onChange: (value) => changes.push(value),
    onDone: (value) => dones.push(value),
  };
  const component = await mount(<PadHarness {...all} />);
  await expect(page.getByTestId(IDS.box)).toBeVisible();
  const update = (more: PadHarnessProps) => component.update(<PadHarness {...all} {...more} />);
  return { changes, dones, update };
}

const value = (page: Page) => page.getByTestId('harness-value');
const read = async (page: Page) =>
  (await value(page).textContent())!.split(',').map(Number) as [number, number];
const scrollTop = (page: Page) => page.getByTestId('harness-scroll').evaluate((el) => el.scrollTop);

// Once a fling is over: ten frames without the scroll moving.
const stillness = (page: Page) =>
  page.getByTestId('harness-scroll').evaluate(async (el) => {
    for (let last = -1, still = 0; still < 10;) {
      await new Promise(requestAnimationFrame);
      still = el.scrollTop === last ? still + 1 : 0;
      last = el.scrollTop;
    }
  });

// The viewport point at a share of the box's width and height, from its top left.
async function at(page: Page, x: number, y: number) {
  const box = (await page.getByTestId(IDS.box).boundingBox())!;
  return [box.x + box.width * x, box.y + box.height * y] as const;
}
const moveTo = async (page: Page, x: number, y: number) =>
  page.mouse.move(...(await at(page, x, y)), { steps: 4 });
const press = async (page: Page, x: number, y: number) => {
  await moveTo(page, x, y);
  await page.mouse.down();
};
const near = async (page: Page, x: number, y: number) =>
  expect
    .poll(async () => {
      const [gotX, gotY] = await read(page);
      return Math.max(Math.abs(gotX - x), Math.abs(gotY - y));
    })
    .toBeLessThanOrEqual(5);

// A finger, through the browser's own touch input.
async function finger(page: Page) {
  const touch = await page.context().newCDPSession(page);
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    ...points: (readonly [number, number])[]
  ) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
}
async function swipeUp(page: Page, x: number, y: number) {
  const send = await finger(page);
  await send('touchStart', [x, y]);
  for (let step = 1; step <= 10; step++) await send('touchMove', [x, y - step * 15]);
  await send('touchEnd');
}
const middleOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
};

test('places at the tapped spot, and moves with a drag', async ({ mount, page }) => {
  const { changes, dones } = await pad(mount, page);

  await press(page, 0.25, 0.25);
  await page.mouse.up();

  await near(page, 250, 750);
  expect(dones).toHaveLength(1);

  await press(page, 0.25, 0.25);
  await moveTo(page, 0.75, 0.5);
  await near(page, 750, 500);
  expect(dones).toHaveLength(1);
  await page.mouse.up();

  await expect.poll(() => dones.length).toBe(2);
  expect(dones[1]).toEqual(changes.at(-1));
  expect(changes.every((c) => Number.isInteger(c!.x) && Number.isInteger(c!.y))).toBe(true);
});

test('places like a tap on the pad when the tap is on a mark', async ({ mount, page }) => {
  const { dones } = await pad(mount, page, { start: { x: 500, y: 500 } });
  const mark = (await page.getByTestId('harness-mark').boundingBox())!;

  await page.mouse.click(mark.x + mark.width - 3, mark.y + mark.height / 2);

  await expect.poll(() => dones.length).toBe(1);
  expect((await read(page))[0]).toBeGreaterThan(530);
});

test('keeps to the edge when a drag leaves the pad', async ({ mount, page }) => {
  const { dones } = await pad(mount, page);

  await press(page, 0.5, 0.5);
  await moveTo(page, 1.3, -0.2);
  await expect(value(page)).toHaveText('1000,1000');
  await moveTo(page, -0.3, 1.4);
  await expect(value(page)).toHaveText('0,0');
  await page.mouse.up();

  await expect.poll(() => dones).toEqual([{ x: 0, y: 0 }]);
});

for (const [zoom, width] of [
  [1, 240],
  [2, 240],
  [1.5, 237],
] as const) {
  test(`reaches both ends by a tap on the edge, at ${zoom * 100} % and ${width} px`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 1300 });
    await pad(mount, page, { width });
    await page.evaluate((z) => (document.body.style.zoom = String(z)), zoom);
    await page.getByTestId(IDS.box).scrollIntoViewIfNeeded();
    const box = (await page.getByTestId(IDS.box).boundingBox())!;

    await page.mouse.click(box.x + 0.5, box.y + box.height - 0.5);
    await expect(value(page)).toHaveText('0,0');
    await page.mouse.click(box.x + box.width - 0.5, box.y + 0.5);
    await expect(value(page)).toHaveText('1000,1000');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await near(page, 500, 500);
  });
}

test('runs y from the bottom for a grid and from the top for a picture', async ({
  mount,
  page,
}) => {
  const { update } = await pad(mount, page);
  await press(page, 0.5, 0.2);
  await page.mouse.up();
  await near(page, 500, 800);

  await update({ yFrom: 'top' });
  await press(page, 0.5, 0.2);
  await page.mouse.up();

  await near(page, 500, 200);
});

test('scrolls the card from beside the pad and not from the pad', async ({ mount, page }) => {
  const { dones } = await pad(mount, page);
  const box = (await page.getByTestId(IDS.box).boundingBox())!;

  // Beside it first: this shows that the swipe does scroll.
  await swipeUp(page, box.x / 2, box.y + box.height - 20);
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(50);
  expect(dones).toHaveLength(0);

  await stillness(page);
  await page.getByTestId('harness-scroll').evaluate((el) => (el.scrollTop = 0));
  await expect.poll(() => scrollTop(page)).toBe(0);
  await swipeUp(page, box.x + box.width / 2, box.y + box.height - 20);

  await expect.poll(() => dones.length).toBe(1);
  expect(await scrollTop(page)).toBe(0);
});

test('places on a card that is scrolled, and leaves it there', async ({ mount, page }) => {
  await pad(mount, page);
  await page.getByTestId('harness-scroll').evaluate((el) => (el.scrollTop = 60));

  await page.touchscreen.tap(...(await at(page, 0.25, 0.25)));

  await near(page, 250, 750);
  expect(await scrollTop(page)).toBe(60);
});

test('ignores a second finger', async ({ mount, page }) => {
  const { changes, dones } = await pad(mount, page);
  const send = await finger(page);
  const first = await at(page, 0.25, 0.25);

  await send('touchStart', first);
  await send('touchStart', first, await at(page, 0.75, 0.75));
  await send('touchMove', first, await at(page, 0.9, 0.9));
  await send('touchEnd');

  await expect.poll(() => dones.length).toBe(1);
  await near(page, 250, 750);
  expect(changes).toHaveLength(1);
});

for (const start of [null, { x: 100, y: 200 }]) {
  test(`puts the value back when the pointer is cancelled, from ${start ? 'a spot' : 'none'}`, async ({
    mount,
    page,
  }) => {
    const { changes, dones } = await pad(mount, page, { start });
    const send = await finger(page);

    await send('touchStart', await at(page, 0.5, 0.5));
    await send('touchMove', await at(page, 0.8, 0.5));
    await near(page, 800, 500);
    await send('touchCancel');

    await expect(value(page)).toHaveText(start ? '100,200' : '-');
    expect(changes.at(-1)).toEqual(start);
    expect(dones).toHaveLength(0);
  });
}

test('keeps the value and says no more once it locks during a drag', async ({ mount, page }) => {
  const { changes, dones, update } = await pad(mount, page);
  await press(page, 0.5, 0.5);
  await near(page, 500, 500);
  const before = changes.length;

  await update({ locked: true });
  await moveTo(page, 0.8, 0.8);
  // Unlocked again, the same drag stays over.
  await update({ locked: false });
  await moveTo(page, 0.9, 0.9);
  await page.mouse.up();

  await near(page, 500, 500);
  expect(changes).toHaveLength(before);
  expect(dones).toHaveLength(0);
});

test('drops a drag when the pad turns to something else', async ({ mount, page }) => {
  const { dones, update } = await pad(mount, page);
  await press(page, 0.5, 0.5);
  await near(page, 500, 500);

  await update({ label: 'Place the second idea' });
  await moveTo(page, 0.8, 0.8);
  await page.mouse.up();

  await near(page, 500, 500);
  expect(dones).toHaveLength(0);
});

test('goes on with a drag while results arrive', async ({ mount, page }) => {
  const { dones, update } = await pad(mount, page);
  await press(page, 0.5, 0.5);
  await near(page, 500, 500);

  await update({ arrived: 2 });
  await expect(page.getByTestId('harness-arrived')).toHaveCount(2);
  await moveTo(page, 0.75, 0.25);
  await near(page, 750, 750);
  await page.mouse.up();

  await expect.poll(() => dones.length).toBe(1);
});

test('takes nothing while locked, and keeps its controls focusable', async ({ mount, page }) => {
  const { changes, dones } = await pad(mount, page, { locked: true, start: { x: 300, y: 300 } });
  const across = page.getByTestId(IDS.across);

  await page.mouse.click(...(await at(page, 0.8, 0.2)));
  await across.focus();
  await page.keyboard.press('ArrowRight');
  await page.mouse.click(...(await middleOf(across)));

  await expect(across).toBeFocused();
  await expect(across).toHaveAttribute('aria-disabled', 'true');
  await expect(across).toHaveValue('300');
  await expect(value(page)).toHaveText('300,300');
  expect(changes).toHaveLength(0);
  expect(dones).toHaveLength(0);
});

const ENDS = [
  'Sehr hoher Nutzen für alle',
  'Deutlich weniger Aufwand',
  'Deutlich weniger Nutzen',
  'Deutlich höherer Aufwand',
] as const;

test('gives long labels their room, and scrolls the card by a swipe on them', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  const { changes, update } = await pad(mount, page);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await page.evaluate(() => document.fonts.ready);
  const slidersTop = () =>
    page.getByTestId(IDS.across).evaluate((el) => el.closest('label')!.offsetTop);
  const without = await slidersTop();

  await update({ ends: ENDS });
  const below = page.getByTestId('harness-below');
  await expect(below).toBeVisible();

  const words = (await below.boundingBox())!;
  const surface = (await page.getByTestId(IDS.surface).boundingBox())!;
  const over = (await page.getByText(ENDS[0]).boundingBox())!;
  const name = (await page.getByText('Effort', { exact: true }).boundingBox())!;
  expect(over.y + over.height).toBeLessThanOrEqual(surface.y);
  expect(words.y).toBeGreaterThanOrEqual(surface.y + surface.height);
  expect(name.y).toBeGreaterThanOrEqual(words.y + words.height);
  expect((await slidersTop()) - without).toBeGreaterThanOrEqual(words.height);

  const label = page.getByText(ENDS[1]);
  await label.scrollIntoViewIfNeeded();
  await stillness(page);
  const from = await scrollTop(page);
  await swipeUp(page, ...(await middleOf(label)));

  await expect.poll(() => scrollTop(page)).toBeGreaterThan(from + 50);
  expect(changes).toEqual([]);
});

test('lets a swipe on a locked pad scroll the card', async ({ mount, page }) => {
  const { update } = await pad(mount, page);
  const [x, y] = await at(page, 0.5, 0.9);

  // Unlocked, the pad keeps the swipe.
  await swipeUp(page, x, y);
  await expect(value(page)).not.toHaveText('-');
  await stillness(page);
  expect(await scrollTop(page)).toBe(0);

  await update({ locked: true });
  await swipeUp(page, x, y);

  await expect.poll(() => scrollTop(page)).toBeGreaterThan(50);
});

for (const [how, tap] of [
  ['click', (page: Page, x: number, y: number) => page.mouse.click(x, y)],
  ['finger', (page: Page, x: number, y: number) => page.touchscreen.tap(x, y)],
] as const) {
  test(`places the middle by a ${how} on the thumb of an unplaced slider`, async ({
    mount,
    page,
  }) => {
    await pad(mount, page);

    await tap(page, ...(await middleOf(page.getByTestId(IDS.up))));

    await expect(value(page)).toHaveText('500,500');
  });
}

test('places nothing by a right click on the thumb of an unplaced slider', async ({
  mount,
  page,
}) => {
  await pad(mount, page);

  await page.getByTestId(IDS.up).click({ button: 'right' });
  await page.keyboard.press('Escape');
  await page.getByTestId(IDS.up).focus();
  await page.keyboard.press('ArrowUp');

  // The first key places the middle. Had the right click placed it, the key would have moved it to 510.
  await expect(value(page)).toHaveText('500,500');
});

test('moves a pin the way the up and down keys point', async ({ mount, page }) => {
  await pad(mount, page, { yFrom: 'top', start: { x: 500, y: 500 } });
  await page.getByTestId(IDS.up).focus();

  for (const [key, expected] of [
    ['ArrowDown', '500,510'],
    ['ArrowUp', '500,500'],
    ['PageDown', '500,600'],
    ['PageUp', '500,500'],
    ['ArrowRight', '500,510'],
    ['Home', '500,0'],
  ] as const) {
    await page.keyboard.press(key);
    await expect(value(page)).toHaveText(expected);
  }
  // The first slider is as ever.
  await page.getByTestId(IDS.across).focus();
  await page.keyboard.press('ArrowDown');
  await expect(value(page)).toHaveText('490,0');
});

for (const locked of [false, true]) {
  test(`shows the focus ring in full strength on an unplaced ${locked ? 'locked ' : ''}slider`, async ({
    mount,
    page,
  }) => {
    const long = 'A name long enough to run over onto a second line of the card';
    await pad(mount, page, { locked, names: [long, 'Value'] });
    const across = page.getByTestId(IDS.across);
    await expect(across).not.toHaveCSS('opacity', '1');

    await page.keyboard.press('Tab');

    await expect(across).toBeFocused();
    await expect(across).toHaveCSS('opacity', '1');
    // The ring reaches 4 px past the slider and leaves the name alone.
    await expect(across).toHaveCSS('outline-width', '2px');
    await expect(across).toHaveCSS('outline-offset', '2px');
    const name = (await page.getByText(long).boundingBox())!;
    expect((await across.boundingBox())!.y - (name.y + name.height)).toBeGreaterThanOrEqual(4);
  });
}

test('takes a new finger when the held one never ended', async ({ mount, page }) => {
  const { dones } = await pad(mount, page);
  const send = await finger(page);
  await send('touchStart', await at(page, 0.25, 0.25));
  await near(page, 250, 750);
  // The end of this touch never reaches the pad.
  const swallowed = await page.evaluateHandle(() => {
    const stop = new AbortController();
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      window.addEventListener(type, (e) => e.stopPropagation(), {
        capture: true,
        signal: stop.signal,
      });
    return stop;
  });
  await send('touchEnd');
  await swallowed.evaluate((stop) => stop.abort());
  expect(dones).toHaveLength(0);

  await page.touchscreen.tap(...(await at(page, 0.75, 0.75)));

  await near(page, 750, 250);
  await expect.poll(() => dones.length).toBe(1);
});

test('places with the keyboard alone', async ({ mount, page }) => {
  const { dones } = await pad(mount, page);
  const across = page.getByRole('slider', { name: 'Effort' });
  const up = page.getByRole('slider', { name: 'Value' });
  await expect(page.getByRole('group', { name: 'Place the first idea' })).toBeVisible();

  // Nothing placed: no slider says a value.
  for (const slider of [across, up])
    await expect(slider).toHaveAttribute('aria-valuetext', 'Not placed yet');

  await page.keyboard.press('Tab');
  await expect(across).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  // The first key places it in the middle.
  await expect(value(page)).toHaveText('500,500');
  await page.keyboard.press('ArrowRight');
  await expect(value(page)).toHaveText('510,500');
  await page.keyboard.press('PageUp');
  await expect(value(page)).toHaveText('610,500');
  await expect(across).toHaveAttribute('aria-valuetext', '61 of 100');
  await page.keyboard.press('End');
  await expect(value(page)).toHaveText('1000,500');

  await page.keyboard.press('Tab');
  await expect(up).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(value(page)).toHaveText('1000,490');
  await page.keyboard.press('PageDown');
  await expect(value(page)).toHaveText('1000,390');
  await page.keyboard.press('Home');
  await expect(value(page)).toHaveText('1000,0');
  expect(await scrollTop(page)).toBe(0);
  expect(dones).toHaveLength(0);
});

test('places the other axis in the middle when a slider is tapped first', async ({
  mount,
  page,
}) => {
  await pad(mount, page);
  const box = (await page.getByTestId(IDS.up).boundingBox())!;

  await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);

  await expect(value(page)).toHaveText('500,1000');
});

test('scrolls the card by a swipe up from a slider, which keeps its value', async ({
  mount,
  page,
}) => {
  const { changes } = await pad(mount, page, { start: { x: 300, y: 300 } });
  const [x, y] = await middleOf(page.getByTestId(IDS.across));

  await swipeUp(page, x, y);

  await expect.poll(() => scrollTop(page)).toBeGreaterThan(50);
  await expect(value(page)).toHaveText('300,300');
  // Nothing, or what the touch set and then the value back.
  expect(changes.at(-1) ?? { x: 300, y: 300 }).toEqual({ x: 300, y: 300 });
});

test('moves a slider with a finger', async ({ mount, page }) => {
  await pad(mount, page, { start: { x: 300, y: 300 } });
  const box = (await page.getByTestId(IDS.across).boundingBox())!;
  const y = box.y + box.height / 2;
  const send = await finger(page);

  await send('touchStart', [box.x + box.width * 0.3, y]);
  for (let step = 1; step <= 10; step++)
    await send('touchMove', [box.x + box.width * (0.3 + 0.08 * step), y + step]);
  await send('touchEnd');

  await expect(value(page)).toHaveText('1000,300');
  expect(await scrollTop(page)).toBe(0);
});

test('is not mirrored on a right-to-left page', async ({ mount, page }) => {
  await pad(mount, page, { start: { x: 500, y: 500 } });
  await page.evaluate(() => (document.documentElement.dir = 'rtl'));

  await press(page, 0.25, 0.5);
  await page.mouse.up();
  await near(page, 250, 500);

  const across = page.getByTestId(IDS.across);
  const box = (await across.boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect.poll(async () => (await read(page))[0]).toBe(0);
  await across.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await read(page))[0]).toBe(10);
});

for (const [name, aspect, box, surface] of [
  ['square', 1, [240, 240], [240, 240]],
  ['tall', 0.5, [160, 320], [160, 320]],
  ['very tall', 0.1, [32, 320], [44, 320]],
  ['very flat', 10, [240, 24], [240, 44]],
] as const) {
  test(`keeps a ${name} pad's shape and a finger's room around it`, async ({ mount, page }) => {
    await pad(mount, page, { aspect });

    const inner = (await page.getByTestId(IDS.box).boundingBox())!;
    const outer = (await page.getByTestId(IDS.surface).boundingBox())!;
    expect([inner.width, inner.height]).toEqual(box);
    expect([outer.width, outer.height]).toEqual(surface);
    for (const id of [IDS.across, IDS.up])
      expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Past the box, still on the surface: the nearest edge.
    await page.mouse.click(outer.x + 1, outer.y + outer.height - 1);
    await expect(value(page)).toHaveText('0,0');
  });
}

test('keeps its shape where there is less room than its width', async ({ mount, page }) => {
  await page.setViewportSize({ width: 200, height: 600 });
  await pad(mount, page);

  const box = (await page.getByTestId(IDS.box).boundingBox())!;
  expect(box.width).toBeLessThan(200);
  expect(box.height).toBeCloseTo(box.width, 0);
});

// Words of the sliders' names that a line break cuts in two: each is measured as a range, and has one box per line.
const cutWords = (page: Page) =>
  page.getByTestId(IDS.root).evaluate((root) =>
    [...root.querySelectorAll('label > span')].flatMap((name) => {
      const text = name.firstChild!;
      return [...text.textContent!.matchAll(/\S+/g)]
        .filter((word) => {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          return range.getClientRects().length > 1;
        })
        .map((word) => word[0]);
    }),
  );

test('wraps long names at 320 px and 200 % text without cutting a word', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  const names = [
    'Umsetzungsaufwand für die Entwicklungsteams',
    'Geschäftswert für unsere Kundschaft',
  ] as const;
  await pad(mount, page, { names });
  const name = page.getByText(names[0]);
  const oneLine = (await name.boundingBox())!.height;

  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await page.evaluate(() => document.fonts.ready);

  await expect.poll(async () => (await name.boundingBox())!.height).toBeGreaterThan(oneLine * 2);
  expect(await cutWords(page)).toEqual([]);
  expect(
    await page.getByTestId('harness-scroll').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBe(0);
  // The measure does see a cut: with far too little room the card breaks a word anywhere.
  await page.setViewportSize({ width: 150, height: 600 });
  await expect.poll(() => cutWords(page)).not.toEqual([]);
});

test('screenshot: a pad with a spot and its sliders', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await pad(mount, page, { aspect: 310 / 230, start: { x: 280, y: 800 } });

  await expect(page.getByTestId(IDS.root)).toHaveScreenshot('place-pad.png');
});
