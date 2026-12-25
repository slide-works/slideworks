import { test, expect } from '@playwright/experimental-ct-react';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright/test';
import type { SlideFinding } from '../../../checks/types';
import { fitFixture } from '../../../test-support/fixtures/fitFixtures';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { MeasureProbe } from '../../../test-support/MeasureProbe';
import { overflows, picture, slide } from '../releaseTwoSlide.helpers';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../testIds';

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

test('a swapped picture that fails leaves the box loading', async ({ mount, page }) => {
  await picture(page, 1680, 1050);
  await page.route('**/api/images/img_second', (route) => route.fulfill({ status: 404 }));
  const component = await mount(slide('pin', LAYOUT_SLOTS.pin));
  await expect(box(page)).not.toHaveAttribute('data-loading');

  await component.update(slide('pin', SWAPPED));

  const image = page.getByRole('img', { name: SWAPPED.image.alt });
  await expect(image).toHaveJSProperty('complete', true);
  await expect(image).toHaveJSProperty('naturalWidth', 0);
  await expect(box(page)).toHaveAttribute('data-loading', '');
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
