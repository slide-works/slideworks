import palettesJson from '@contracts/palettes.json' with { type: 'json' };
import { test, expect } from '@playwright/experimental-ct-react';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright/test';
import type { SlideFinding } from '../../../checks/types';
import type { PollControlView } from '../../../polls/types';
import { PollScreenFixture } from '../../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../../slides/SlideRenderer';
import { lookViewOf } from '../../../test-support/fixtures/lookViewOf';
import { questionControlView } from '../../../test-support/fixtures/questionStates';
import { fitFixture } from '../../../test-support/fixtures/fitFixtures';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { MeasureProbe } from '../../../test-support/MeasureProbe';
import { overflows, picture, slide } from '../releaseTwoSlide.helpers';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../testIds';
import type { PinDot } from './heat';
import { DARK, PHONE, PINS, SIGN_UP } from './screens.helpers';
import { PIN_SLIDE_TEST_IDS as PIN } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

for (const [fixture, width, height] of [
  ['pinWide', 4000, 200],
  ['pinTall', 200, 4000],
] as const) {
  test(`${fixture} draws the whole picture inside the body`, async ({ mount, page }) => {
    await picture(page, width, height);
    const slots = fitFixture(fixture).slots as { image: { alt: string } };
    await mount(slide('pin', slots));

    await expect(page.getByTestId(IDS.kicker)).toHaveText('Pin on image');
    const image = page.getByRole('img', { name: slots.image.alt });
    await expect(image).toHaveJSProperty('naturalWidth', width);
    expect(await overflows(page)).toBe(0);
    const box = (await image.boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(width / height, 1);
  });
}

// Servers a test started, closed after it whether it passed or not.
const servers: Server[] = [];
test.afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

// A server that sends the first half of a PNG and the rest only when told to, for the images `pattern` matches.
async function halfSent(page: Page, width: number, height: number, pattern = '**/api/images/**') {
  const url = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d')!;
      // Noise, so the file is large and half of its bytes is about half of the picture.
      const pixels = context.createImageData(w, h);
      for (let i = 0; i < pixels.data.length; i++) pixels.data[i] = (i * 7919) % 251;
      context.putImageData(pixels, 0, 0);
      return canvas.toDataURL('image/png');
    },
    [width, height],
  );
  const file = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  let finish = () => {};
  const server = createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'image/png', 'content-length': file.length });
    response.write(file.subarray(0, file.length / 2));
    finish = () => response.end(file.subarray(file.length / 2));
  });
  servers.push(server);
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const { port } = server.address() as AddressInfo;
  await page.route(pattern, (route) =>
    route.continue({ url: `http://127.0.0.1:${port}/picture.png` }),
  );
  return { finish: () => finish() };
}

const insideBody = async (page: Page) => {
  const body = (await page.locator('.sw-body').boundingBox())!;
  const image = (await page.getByRole('img').boundingBox())!;
  expect(image.x).toBeGreaterThanOrEqual(body.x - 1);
  expect(image.y).toBeGreaterThanOrEqual(body.y - 1);
  expect(image.x + image.width).toBeLessThanOrEqual(body.x + body.width + 1);
  expect(image.y + image.height).toBeLessThanOrEqual(body.y + body.height + 1);
};

const shape = async (page: Page) => {
  const box = (await page.getByRole('img').boundingBox())!;
  return box.width / box.height;
};

for (const [width, height] of [
  [750, 1334],
  [1680, 1050],
] as const) {
  test(`a half loaded ${width} by ${height} pin picture stays inside the body`, async ({
    mount,
    page,
  }) => {
    const server = await halfSent(page, width, height);
    await mount(slide('pin', LAYOUT_SLOTS.pin));
    const image = page.getByRole('img');
    // The size is known from the first bytes, and the file isn't all there.
    await expect(image).toHaveJSProperty('naturalWidth', width);
    await expect(image).toHaveJSProperty('complete', false);

    await insideBody(page);

    server.finish();
    await expect(image).toHaveJSProperty('complete', true);
    await expect.poll(() => shape(page)).toBeCloseTo(width / height, 2);
    await insideBody(page);
  });
}

test('a pin picture the browser already has takes its final shape', async ({ mount, page }) => {
  await picture(page, 750, 1334);
  await page.evaluate(async (src) => {
    const held = new Image();
    held.src = src;
    await held.decode();
    Object.assign(window, { held });
  }, `/api/images/${LAYOUT_SLOTS.pin.image.image}`);
  await mount(slide('pin', LAYOUT_SLOTS.pin));

  await expect.poll(() => shape(page)).toBeCloseTo(750 / 1334, 2);
  await insideBody(page);
});

const palettes = palettesJson.palettes.map((palette) => palette.name);
const SWAPPED = { ...LAYOUT_SLOTS.pin, image: { image: 'img_second', alt: 'A second picture' } };
const box = (page: Page) => page.getByRole('img').locator('..');

test('a swapped picture is loading until it has a shape of its own', async ({ mount, page }) => {
  await picture(page, 1680, 1050);
  const component = await mount(slide('pin', LAYOUT_SLOTS.pin));
  await expect(box(page)).not.toHaveAttribute('data-loading');
  await expect.poll(() => shape(page)).toBeCloseTo(1680 / 1050, 2);
  const server = await halfSent(page, 750, 1334, '**/api/images/img_second');

  await component.update(slide('pin', SWAPPED));

  const image = page.getByRole('img', { name: SWAPPED.image.alt });
  await expect(image).toHaveJSProperty('naturalWidth', 750);
  await expect(image).toHaveJSProperty('complete', false);
  await expect(box(page)).toHaveAttribute('data-loading', '');
  await insideBody(page);

  server.finish();
  await expect(box(page)).not.toHaveAttribute('data-loading');
  await expect.poll(() => shape(page)).toBeCloseTo(750 / 1334, 2);
  await expect.poll(async () => (await box(page).boundingBox())!.width).toBeLessThan(400);
  await insideBody(page);
});

test('a swapped picture that fails leaves the box loading, with no heat', async ({
  mount,
  page,
}) => {
  await picture(page, 1680, 1050);
  await page.route('**/api/images/img_second', (route) => route.fulfill({ status: 404 }));
  const component = await mount(live(view([[500, 500, 6]])));
  await expect(page.getByTestId(PIN.heat)).toHaveCount(1);

  await component.update(live(view([[500, 500, 6]], SWAPPED), SWAPPED));

  const image = page.getByRole('img', { name: SWAPPED.image.alt });
  await expect(image).toHaveJSProperty('complete', true);
  await expect(image).toHaveJSProperty('naturalWidth', 0);
  await expect(box(page)).toHaveAttribute('data-loading', '');
  await expect(page.getByTestId(PIN.summary)).toContainText('6 pins');
  await expect(page.getByTestId(PIN.heat)).toHaveCount(0);
});

// The presenter's view of an open pin round on `slots`, with these pins.
function view(dots: PinDot[], slots = LAYOUT_SLOTS.pin, roomSeesCounts = true) {
  return questionControlView('pin', {
    ask: { type: 'pin', image: slots.image },
    roomSeesCounts,
    answered: dots.reduce((sum, [, , count]) => sum + count, 0),
    results: { type: 'pin', dots, busiest: { region: 'topLeft', count: dots[0]?.[2] ?? 0 } },
  });
}

function live(control: PollControlView, slots = LAYOUT_SLOTS.pin, palette = 'cobalt') {
  return (
    <PollScreenFixture control={control}>
      <SlideRenderer
        slide={
          {
            number: control.slide,
            layout: 'pin',
            part: null,
            deepDive: false,
            slots,
          } as RenderableSlide
        }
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
    </PollScreenFixture>
  );
}

// The heat map's colour and opacity at a pin's x and y.
const heatAt = (page: Page, x: number, y: number) =>
  page.getByTestId(PIN.heat).evaluate(
    (canvas: HTMLCanvasElement, at) => {
      const column = Math.min(canvas.width - 1, Math.floor((at.x / 1000) * canvas.width));
      const row = Math.min(canvas.height - 1, Math.floor((at.y / 1000) * canvas.height));
      const [r, g, b, a] = canvas.getContext('2d')!.getImageData(column, row, 1, 1).data;
      return { r, g, b, a };
    },
    { x, y },
  );

// The middle of the most opaque pixels within a tenth of the picture around x and y, in the dots' own units.
const hottestNear = (page: Page, x: number, y: number) =>
  page.getByTestId(PIN.heat).evaluate(
    (canvas: HTMLCanvasElement, at) => {
      const { width, height } = canvas;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
      let most = 0;
      let found: [number, number][] = [];
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          const spot: [number, number] = [
            ((column + 0.5) / width) * 1000,
            ((row + 0.5) / height) * 1000,
          ];
          if (Math.abs(spot[0] - at.x) > 100 || Math.abs(spot[1] - at.y) > 100) continue;
          const alpha = data[4 * (row * width + column) + 3];
          if (alpha > most) [most, found] = [alpha, []];
          if (alpha === most) found.push(spot);
        }
      }
      const mean = (axis: 0 | 1) => found.reduce((sum, spot) => sum + spot[axis], 0) / found.length;
      return { x: mean(0), y: mean(1) };
    },
    { x, y },
  );

const heatPixels = (page: Page) =>
  page.getByTestId(PIN.heat).evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

// The ramp's ends: the cool blue has most blue, the hot red far more red than green.
type Heat = Awaited<ReturnType<typeof heatAt>>;
const isCool = ({ r, g, b }: Heat) => b > r && b > g;
const isHot = ({ r, g, b }: Heat) => r > 2 * g && r > 2 * b;

test('puts heat where the pins are, on a tall and a wide picture', async ({ mount, page }) => {
  // In the corners and off centre, so a swapped or flipped axis shows.
  const dots: PinDot[] = [
    [10, 10, 1],
    [990, 990, 1],
    [210, 710, 4],
  ];
  const component = await mount(<div />);
  for (const [image, width, height] of [
    ['img_tall', 750, 1334],
    ['img_wide', 4000, 500],
  ] as const) {
    await page.route(`**/api/images/${image}`, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`,
      }),
    );
    const slots = { ...LAYOUT_SLOTS.pin, image: { image, alt: 'A floor plan' } };

    await component.update(live(view(dots, slots), slots));

    await expect.poll(() => shape(page)).toBeCloseTo(width / height, 2);
    await expect(page.getByTestId(PIN.heat)).toHaveCount(1);
    const drawn = (await page.getByTestId(PIN.heat).boundingBox())!;
    const picked = (await page.getByRole('img').boundingBox())!;
    for (const side of ['x', 'y', 'width', 'height'] as const)
      expect(drawn[side]).toBeCloseTo(picked[side], 0);
    for (const [x, y] of dots) {
      const hottest = await hottestNear(page, x, y);
      expect(Math.abs(hottest.x - x)).toBeLessThanOrEqual(10);
      expect(Math.abs(hottest.y - y)).toBeLessThanOrEqual(10);
    }
    for (const [x, y] of [
      [990, 10],
      [10, 990],
      [710, 210],
      [500, 500],
    ])
      expect((await heatAt(page, x, y)).a).toBe(0);
    await expect(page.getByTestId(PIN.summary)).toHaveText(
      '6 pinsBusiest part of the picture: top left',
    );
    await expect(page.getByTestId(PIN.heat)).toHaveAttribute('aria-hidden', 'true');
  }
});

test('shows only the picture while hidden', async ({ mount, page }) => {
  await picture(page, 1680, 1050);
  const dots: PinDot[] = [[500, 500, 6]];
  const component = await mount(live(view(dots)));
  await expect(page.getByTestId(PIN.heat)).toHaveCount(1);

  await component.update(live(view(dots, LAYOUT_SLOTS.pin, false)));

  await expect(page.getByTestId(IDS.hiddenNote)).toBeVisible();
  await expect(box(page)).not.toHaveAttribute('data-loading');
  await expect(page.getByTestId(PIN.heat)).toHaveCount(0);
  await expect(page.getByTestId(PIN.summary)).toHaveCount(0);

  await component.update(live(view([])));

  await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
  await expect(page.getByTestId(PIN.heat)).toHaveCount(0);
  await expect(page.getByTestId(PIN.summary)).toHaveCount(0);
});

test('does not make one pin look like a crowd', async ({ mount, page }) => {
  await picture(page, 1680, 1050);
  const component = await mount(live(view([[500, 500, 1]])));
  const alone = await heatAt(page, 500, 500);
  expect(isCool(alone)).toBe(true);

  // Five guests, three of them on one spot: that spot is as hot as it gets.
  await component.update(
    live(
      view([
        [200, 200, 3],
        [500, 500, 1],
        [800, 800, 1],
      ]),
    ),
  );
  await expect.poll(async () => isHot(await heatAt(page, 200, 200))).toBe(true);
  const few = await heatAt(page, 200, 200);
  expect(isCool(await heatAt(page, 500, 500))).toBe(true);
  expect(few.a).toBeGreaterThan(alone.a + 40);

  // A thousand guests: the busiest spot is still the hottest, fewer pins are fainter, and one pin still shows.
  await component.update(
    live(
      view([
        [200, 200, 900],
        [500, 500, 1],
        [800, 800, 99],
      ]),
    ),
  );
  await expect.poll(async () => (await heatAt(page, 800, 800)).a).toBeLessThan(few.a - 40);
  expect(isHot(await heatAt(page, 200, 200))).toBe(true);
  const hundred = await heatAt(page, 800, 800);
  const single = await heatAt(page, 500, 500);
  expect(isCool(single)).toBe(true);
  expect(single.a).toBeGreaterThan(100);
  expect(hundred.a).toBeGreaterThan(single.a + 10);
});

for (const [most, second] of [
  [900, 300],
  [12, 4],
]) {
  test(`warms a second crowd of ${second} beside one of ${most}`, async ({ mount, page }) => {
    await picture(page, 1680, 1050);

    await mount(
      live(
        view([
          [200, 200, most],
          [500, 500, second],
          [800, 800, 1],
        ]),
      ),
    );

    const crowd = await heatAt(page, 500, 500);
    expect(crowd.r).toBeGreaterThan(crowd.b);
    expect(isCool(await heatAt(page, 800, 800))).toBe(true);
  });
}

// What the room sees at x and y of the picture, the heat map over it.
async function seenAt(page: Page, x: number, y: number) {
  const box = (await page.getByRole('img').boundingBox())!;
  const clip = {
    x: box.x + (x / 1000) * box.width,
    y: box.y + (y / 1000) * box.height,
    width: 1,
    height: 1,
  };
  const shot = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = document.createElement('canvas').getContext('2d')!;
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }, shot);
}

// An sRGB colour in CIE Lab, where distance is about how different two colours look.
function lab(rgb: number[]) {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const distance = (one: number[], other: number[]) =>
  Math.hypot(...lab(one).map((part, i) => part - lab(other)[i]));

for (const [shade, fill] of [
  ['light', '#fff'],
  ['dark', '#0b0d10'],
]) {
  test(`tells one pin from the busiest spot on a ${shade} picture in every palette`, async ({
    mount,
    page,
  }) => {
    await page.route('**/api/images/**', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="1680" height="1050"><rect width="100%" height="100%" fill="${fill}"/></svg>`,
      }),
    );
    const control = view([
      [200, 200, 1],
      [700, 600, 6],
    ]);
    const component = await mount(<div />);
    const drawn = new Set<string>();
    expect(palettes.length).toBeGreaterThanOrEqual(4);

    for (const palette of palettes) {
      await component.update(live(control, LAYOUT_SLOTS.pin, palette));
      await expect(box(page)).not.toHaveAttribute('data-loading');

      const one = await seenAt(page, 200, 200);
      const busiest = await seenAt(page, 700, 600);

      expect(distance(one, busiest), palette).toBeGreaterThan(50);
      drawn.add(await heatPixels(page));
    }

    expect(drawn.size).toBe(1);
  });
}

test('keeps the picture in sight under pins spread all over it', async ({ mount, page }) => {
  await picture(page, 1680, 1050);
  const dots: PinDot[] = [];
  for (let y = 10; y < 1000; y += 40) for (let x = 10; x < 1000; x += 25) dots.push([x, y, 1]);

  await mount(live(view(dots)));

  const { a } = await heatAt(page, 510, 490);
  expect(a).toBeGreaterThan(80);
  expect(a).toBeLessThan(140);
});

test('draws the same pins the same way in any order', async ({ mount, page }) => {
  await picture(page, 1680, 1050);
  const dots: PinDot[] = [
    [410, 430, 7],
    [430, 450, 3],
    [450, 430, 2],
    [570, 650, 12],
  ];
  const component = await mount(live(view(dots)));
  await expect(page.getByTestId(PIN.heat)).toHaveCount(1);
  const first = await heatPixels(page);

  await component.unmount();
  await mount(live(view([...dots].reverse())));

  await expect(page.getByTestId(PIN.heat)).toHaveCount(1);
  expect(await heatPixels(page)).toBe(first);
});

test('draws no heat over a picture that fails', async ({ mount, page }) => {
  await page.route('**/api/images/**', (route) => route.fulfill({ status: 404 }));
  await mount(live(view([[500, 500, 6]])));

  const image = page.getByRole('img', { name: LAYOUT_SLOTS.pin.image.alt });
  await expect(image).toHaveJSProperty('complete', true);
  await expect(page.getByTestId(PIN.summary)).toContainText('6 pins');
  await expect(page.getByTestId(PIN.heat)).toHaveCount(0);
});

// check_deck's image rule, on the slide as it draws it.
for (const [name, width, height, blurry] of [
  ['a tall phone picture', 750, 1334, false],
  ['a really small picture', 200, 150, true],
] as const) {
  test(`check_deck on ${name} ${blurry ? 'says it is blurry' : 'finds nothing'}`, async ({
    mount,
    page,
  }) => {
    await picture(page, width, height);
    const component = await mount(
      <MeasureProbe slide={1}>{slide('pin', LAYOUT_SLOTS.pin)}</MeasureProbe>,
    );

    const image = page.getByRole('img', { name: LAYOUT_SLOTS.pin.image.alt });
    await expect(image).toHaveJSProperty('naturalWidth', width);
    await expect(component).toHaveAttribute('data-findings', /.+/);
    const findings = JSON.parse((await component.getAttribute('data-findings'))!) as SlideFinding[];
    expect(findings.map((f) => f.rule).filter((rule) => rule.startsWith('image'))).toEqual(
      blurry ? ['imageLowResolution'] : [],
    );
  });
}

// The whole slide as the design draws it, on its own picture.
for (const { name, file, body, dots, palette } of [
  { name: 'pins', file: 'pin-slide', body: SIGN_UP, dots: PINS, palette: 'cobalt' },
  { name: 'one pin', file: 'pin-slide-one', body: SIGN_UP, dots: [PINS[0]], palette: 'cobalt' },
  { name: 'a tall picture', file: 'pin-slide-tall', body: PHONE, dots: PINS, palette: 'cobalt' },
  { name: 'a dark palette', file: 'pin-slide-dark', body: DARK, dots: PINS, palette: 'midnight' },
]) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    await page.route('**/api/images/**', (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body }),
    );
    const control = view(dots);
    const component = await mount(live(control, LAYOUT_SLOTS.pin, palette));
    await expect(page.getByTestId(PIN.heat)).toBeVisible();

    await expect(component).toHaveScreenshot(`${file}.png`);
  });
}
