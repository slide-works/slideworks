import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { stubApi } from '../../test-support/stubApi';
import { textContrasts } from './screens/contrast.helpers';
import { sampleOf } from './screens/guide.helpers';
import { shot, type ShotName } from './screens/shots.helpers';

const ROUTE = '/render/picture#token=phones-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

const sample = sampleOf('phones');
type Screen = { image: string; alt: string; caption?: string };
type Made = { name: ShotName; width: number; height: number };

type Options = {
  screens?: Screen[];
  highlight?: number | null;
  slot?: string;
  surface?: 'light' | 'dark';
  palette?: string;
  // The invented screenshot of each screen, by file name. A name not here is given a phone-shaped one.
  made?: Record<string, Made>;
};

const files = ['harbour-details.png', 'harbour-pay.png', 'harbour-extra.png'];
const PHONE: Made = { name: 'phone-pay', width: 1170, height: 2532 };

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  {
    screens,
    highlight,
    slot = 'image',
    surface = 'light',
    palette = 'cobalt',
    made = {},
  }: Options = {},
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  const data = {
    screens: screens ?? (sample.data.screens as Screen[]),
    ...(highlight === null ? {} : { highlight: highlight ?? sample.data.highlight }),
  };
  const images = [];
  for (const screen of data.screens) {
    const wanted = made[screen.image] ?? {
      ...PHONE,
      name: screen.image.includes('details') ? 'phone-details' : 'phone-pay',
    };
    images.push(await shot(page, wanted.name, wanted.width, wanted.height, screen.image));
  }
  await page.getByTestId('picture-images').setInputFiles(images);
  await page.getByTestId('picture-file').setInputFiles({
    name: 'picture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ ...sample, slot, surface, look: lookViewOf('talk', palette), data }),
    ),
  });
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}

const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
const box = async (locator: Locator) => (await locator.boundingBox())!;

const three = (caption: (n: number) => string | undefined): Screen[] =>
  files.map((image, n) => ({ image, alt: `Screen ${n + 1}`, caption: caption(n) }));

test('phones picture draws the guide sample as two phones in one frame, the second highlighted', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  await noError(page);
  const phones = picture.getByTestId('phone');
  await expect(phones).toHaveCount(2);
  await expect(phones.nth(0)).toContainText('Before: 9 fields');
  await expect(phones.nth(1)).toContainText('After: 1 tap');
  const [one, two] = [
    await box(phones.nth(0).locator('[data-fit]')),
    await box(phones.nth(1).locator('[data-fit]')),
  ];
  expect(one.width).toBe(two.width);
  expect(one.height).toBe(two.height);
  expect(one.x + one.width).toBeLessThan(two.x);
  await expect(phones.nth(0)).not.toHaveAttribute('data-highlighted', /.*/);
  await expect(phones.nth(1)).toHaveAttribute('data-highlighted', '');
  await expect(picture.getByRole('figure').first()).toHaveAccessibleName('2 phone screens');
});

test('phones picture marks the highlighted screen with a ring, a bold caption and words', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, { highlight: 1 });

  await noError(page);
  const phones = picture.getByTestId('phone');
  await expect(phones.nth(0)).toHaveAttribute('data-highlighted', '');
  await expect(phones.nth(1)).not.toHaveAttribute('data-highlighted', /.*/);
  const [lit, quiet] = [phones.nth(0), phones.nth(1)];
  expect(await lit.locator('figcaption').evaluate((el) => getComputedStyle(el).fontWeight)).toBe(
    '700',
  );
  expect(await quiet.locator('figcaption').evaluate((el) => getComputedStyle(el).fontWeight)).toBe(
    '600',
  );
  const ring = (phone: Locator) =>
    phone.locator('[data-fit]').evaluate((el) => getComputedStyle(el).boxShadow);
  expect(await ring(lit)).not.toBe(await ring(quiet));
  await expect(picture.locator('figure > figcaption').last()).toContainText(
    'Screen 1 (highlighted)',
  );
});

test('phones picture draws each phone with the screenshot of its own screen', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    made: {
      'harbour-details.png': { name: 'phone-details', width: 780, height: 1688 },
      'harbour-pay.png': { name: 'phone-pay', width: 1170, height: 2532 },
    },
  });

  await noError(page);
  const sizes = await picture
    .getByTestId('phone')
    .locator('img')
    .evaluateAll((all) =>
      all.map((el) => [
        (el as HTMLImageElement).naturalWidth,
        (el as HTMLImageElement).naturalHeight,
      ]),
    );
  expect(sizes).toEqual([
    [780, 1688],
    [1170, 2532],
  ]);
});

test('phones picture rings the highlighted phone in the accent colour', async ({ mount, page }) => {
  const picture = await draw(mount, page, { highlight: 1 });

  await noError(page);
  const accent = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--sw-accent)';
    document.querySelector('[data-testid="picture"]')!.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  const ring = (index: number) =>
    picture
      .getByTestId('phone')
      .nth(index)
      .locator('[data-fit]')
      .evaluate((el) => getComputedStyle(el).boxShadow);
  expect(await ring(0)).toContain(accent);
  expect(await ring(1)).not.toContain(accent);
});

test('phones picture refuses a highlight past the number of screens', async ({ mount, page }) => {
  await draw(mount, page, { highlight: 3 });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'data.highlight: at most 2 (the number of screens)',
  );
});

test('phones picture fits a screenshot of the wrong shape whole inside the screen', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    screens: [{ image: 'harbour-wide.png', alt: 'A wide window' }],
    highlight: null,
    made: { 'harbour-wide.png': { name: 'grid', width: 3200, height: 800 } },
  });

  await noError(page);
  const image = picture.locator('img');
  const [own, screen] = [await box(image), await box(image.locator('..'))];
  expect(own.width / own.height).toBeCloseTo(4, 1);
  expect(own.width).toBeLessThanOrEqual(screen.width);
  expect(own.height).toBeLessThan(screen.height);
  expect(
    await image.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]),
  ).toEqual([3200, 800]);
});

test('phones picture draws a small screenshot no larger than its own pixels at 2x', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    screens: [{ image: 'harbour-small.png', alt: 'A small screen' }],
    highlight: null,
    made: { 'harbour-small.png': { name: 'grid', width: 200, height: 400 } },
  });

  await noError(page);
  const own = await box(picture.locator('img'));
  expect(own.width).toBeLessThanOrEqual(100);
  expect(own.height).toBeLessThanOrEqual(200);
});

test('phones picture says a screenshot that cannot be decoded can not be read', async ({
  mount,
  page,
}) => {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page
    .getByTestId('picture-images')
    .setInputFiles([
      { name: 'harbour-details.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
      await shot(page, 'phone-pay', 390, 844, 'harbour-pay.png'),
    ]);
  await page.getByTestId('picture-file').setInputFiles({
    name: 'picture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...sample, look: lookViewOf('talk', 'cobalt') })),
  });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'images: "harbour-details.png" can\'t be read',
  );
});

// The longest caption the data allows, in the scripts that take the most room.
const CAPTIONS = {
  german: 'Donaudampfschifffahrtsgesellsch',
  japanese:
    '宿泊料金は合計金額で最初に表示されるため手数料の追加で驚くことがありません。必ず確認'.slice(
      0,
      32,
    ),
  thai: 'ราคารวมแสดงก่อนเสมอเพื่อไม่ให้มีค่าธรรมเนียม'.slice(0, 32),
  word: 'x'.repeat(32),
  words: 'Total price shown first, always',
} as const;

for (const slot of ['image-points', 'column', 'image-right', 'image'] as const) {
  for (const [script, caption] of Object.entries(CAPTIONS)) {
    test(`phones picture draws three phones with the longest ${script} captions whole in the ${slot} slot`, async ({
      mount,
      page,
    }) => {
      const picture = await draw(mount, page, {
        slot,
        screens: three(() => caption),
        highlight: 2,
      });

      await noError(page);
      const root = await box(picture);
      const phones = picture.getByTestId('phone');
      for (let index = 0; index < 3; index += 1) {
        const [frame, label] = [
          await box(phones.nth(index).locator('[data-fit]')),
          await box(phones.nth(index).locator('figcaption')),
        ];
        expect(frame.y + frame.height).toBeLessThanOrEqual(label.y);
        expect(label.x).toBeGreaterThanOrEqual(root.x - 0.5);
        expect(label.x + label.width).toBeLessThanOrEqual(root.x + root.width + 0.5);
        expect(label.y + label.height).toBeLessThanOrEqual(root.y + root.height + 0.5);
        expect(frame.y).toBeGreaterThanOrEqual(root.y);
      }
    });
  }
}

test('phones picture gives the screens, captions and highlight in words that are not drawn', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  const words = picture.locator('figure > figcaption').last();
  await expect(words).toContainText('2 phone screens.');
  await expect(words).toContainText(
    'Screen 2 (highlighted): A booking summary with one Pay button',
  );
  await expect(words).toContainText('Caption: Before: 9 fields');
  expect((await box(words)).width).toBeLessThanOrEqual(1);
});

for (const [name, palette, surface] of [
  ['Cobalt light', 'cobalt', 'light'],
  ['Cobalt dark', 'cobalt', 'dark'],
  ['Midnight light', 'midnight', 'light'],
] as const) {
  test(`phones picture reads at 4.5 to 1 on ${name}`, async ({ mount, page }) => {
    const picture = await draw(mount, page, {
      palette,
      surface,
      screens: three((n) => `Step ${n + 1}`),
      highlight: 2,
    });

    await noError(page);
    const found = await textContrasts(picture);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const { text, ratio } of found) expect(ratio, text).toBeGreaterThanOrEqual(4.5);
  });
}

test('screenshot: phones picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page);
  await expect(picture).toHaveScreenshot('phones-light.png');
});

test('screenshot: phones picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, { surface: 'dark' });
  await expect(picture).toHaveScreenshot('phones-dark.png');
});

test('screenshot: phones picture with three screens in the column', async ({ mount, page }) => {
  const picture = await draw(mount, page, {
    slot: 'column',
    screens: three((n) => `Step ${n + 1}`),
    highlight: 2,
  });
  await expect(picture).toHaveScreenshot('phones-column.png');
});

test('screenshot: phones picture on Midnight with the light surface', async ({ mount, page }) => {
  const picture = await draw(mount, page, { palette: 'midnight' });
  await expect(picture).toHaveScreenshot('phones-midnight.png');
});

for (const slot of ['image-points', 'column'] as const) {
  test(`screenshot: phones picture with the fullest data in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, {
      slot,
      screens: three(() => CAPTIONS.japanese),
      highlight: 2,
    });
    await expect(picture).toHaveScreenshot(`phones-fullest-${slot}.png`);
  });
}
