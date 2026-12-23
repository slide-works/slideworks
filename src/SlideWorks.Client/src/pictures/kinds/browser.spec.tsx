import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { stubApi } from '../../test-support/stubApi';
import { textContrasts } from './screens/contrast.helpers';
import { sampleOf } from './screens/guide.helpers';
import { shot, type ShotName } from './screens/shots.helpers';

const ROUTE = '/render/picture#token=browser-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

const sample = sampleOf('browser');
type Slot = 'image' | 'image-points' | 'image-right' | 'column';

type Options = {
  data?: Record<string, unknown>;
  slot?: Slot;
  surface?: 'light' | 'dark';
  palette?: string;
  picture?: { name: ShotName; width: number; height: number };
};

// Draws the guide's sample, or the data given, with an invented screenshot beside it, and waits until it has settled.
async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  { data, slot = 'image', surface = 'light', palette = 'cobalt', picture }: Options = {},
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  const wanted = picture ?? { name: 'stays', width: 1600, height: 1000 };
  await page
    .getByTestId('picture-images')
    .setInputFiles(await shot(page, wanted.name, wanted.width, wanted.height, 'harbour-stays.png'));
  await page.getByTestId('picture-file').setInputFiles({
    name: 'picture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        ...sample,
        slot,
        surface,
        look: lookViewOf('talk', palette),
        data: data ?? sample.data,
      }),
    ),
  });
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}

const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);

const box = async (locator: Locator) => (await locator.boundingBox())!;
const centre = async (locator: Locator) => {
  const b = await box(locator);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

const note = (x: number, y: number, text: string) => ({ x, y, text });
const base = { image: 'harbour-stays.png', alt: 'The Harbour stays page' };

test('browser picture draws the guide sample with the notes beside the window', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  await noError(page);
  const frame = picture.getByTestId('browser-frame');
  await expect(picture.getByTestId('browser-address')).toHaveText('harbour.example/stays');
  const notes = picture.getByTestId('browser-notes').locator('li');
  await expect(notes).toHaveText(['1One search bar', '2Total price first', '3Rates in 40 ms']);
  const [window, list] = [await box(frame), await box(picture.getByTestId('browser-notes'))];
  expect(window.x + window.width).toBeLessThan(list.x);
  await expect(picture.getByRole('figure')).toHaveAccessibleName(String(sample.data.alt));
});

test('browser picture puts each dot at its percentage of the page image', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    picture: { name: 'grid', width: 1600, height: 1000 },
    data: { ...base, notes: [note(25, 60, 'Left and low'), note(75, 20, 'Right and high')] },
  });

  await noError(page);
  const image = await box(picture.locator('img'));
  const dots = picture.getByTestId('browser-dot');
  const [first, second] = [await centre(dots.nth(0)), await centre(dots.nth(1))];
  expect(first.x).toBeCloseTo(image.x + image.width * 0.25, 0);
  expect(first.y).toBeCloseTo(image.y + image.height * 0.6, 0);
  expect(second.x).toBeCloseTo(image.x + image.width * 0.75, 0);
  expect(second.y).toBeCloseTo(image.y + image.height * 0.2, 0);
});

test('browser picture keeps a dot at the corners whole inside the page image', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    data: { ...base, notes: [note(0, 0, 'Top left'), note(100, 100, 'Bottom right')] },
  });

  await noError(page);
  const image = await box(picture.locator('img'));
  const dots = picture.getByTestId('browser-dot');
  for (const index of [0, 1]) {
    const dot = await box(dots.nth(index));
    expect(dot.x).toBeGreaterThanOrEqual(image.x - 0.5);
    expect(dot.y).toBeGreaterThanOrEqual(image.y - 0.5);
    expect(dot.x + dot.width).toBeLessThanOrEqual(image.x + image.width + 0.5);
    expect(dot.y + dot.height).toBeLessThanOrEqual(image.y + image.height + 0.5);
  }
  const [first, second] = [await box(dots.nth(0)), await box(dots.nth(1))];
  expect(first.x).toBeLessThan(second.x);
});

test('browser picture keeps two notes one percent apart readable, each number whole and apart', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    data: {
      ...base,
      notes: [note(50, 50, 'First'), note(51, 51, 'Second'), note(50, 51, 'Third')],
    },
  });

  await noError(page);
  const dots = picture.getByTestId('browser-dot');
  await expect(dots).toHaveText(['1', '2', '3']);
  const centres = [await centre(dots.nth(0)), await centre(dots.nth(1)), await centre(dots.nth(2))];
  for (const [a, b] of [
    [0, 1],
    [0, 2],
    [1, 2],
  ] as const)
    expect(
      Math.hypot(centres[a]!.x - centres[b]!.x, centres[a]!.y - centres[b]!.y),
    ).toBeGreaterThanOrEqual(40);
});

for (const [name, natural] of [
  ['very tall', { width: 800, height: 6400 }],
  ['very wide', { width: 6400, height: 800 }],
] as const) {
  test(`browser picture draws a ${name} page image whole, in its own shape`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, {
      picture: { name: 'grid', ...natural },
      data: { ...base, address: 'harbour.example', notes: [note(50, 50, 'Middle')] },
    });

    await noError(page);
    const image = await box(picture.locator('img'));
    expect(image.width / image.height).toBeCloseTo(natural.width / natural.height, 1);
    const frame = await box(picture.getByTestId('browser-frame'));
    expect(image.x).toBeGreaterThanOrEqual(frame.x);
    expect(image.x + image.width).toBeLessThanOrEqual(frame.x + frame.width);
    const root = await box(picture);
    expect(frame.y).toBeGreaterThanOrEqual(root.y);
    expect(frame.y + frame.height).toBeLessThanOrEqual(root.y + root.height);
    const size = await picture
      .locator('img')
      .evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]);
    expect(size).toEqual([natural.width, natural.height]);
  });
}

test('browser picture never draws a small page image larger than its own pixels at 2x', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    picture: { name: 'grid', width: 400, height: 250 },
    data: { ...base },
  });

  await noError(page);
  const image = await box(picture.locator('img'));
  expect(image.width).toBeLessThanOrEqual(200);
  expect(image.height).toBeLessThanOrEqual(125);
});

test('browser picture says a page image that cannot be decoded can not be read', async ({
  mount,
  page,
}) => {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-images').setInputFiles({
    name: 'harbour-stays.png',
    mimeType: 'image/png',
    buffer: Buffer.from('this is not a picture'),
  });
  await page.getByTestId('picture-file').setInputFiles({
    name: 'picture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...sample, look: lookViewOf('talk', 'cobalt') })),
  });

  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'images: "harbour-stays.png" can\'t be read',
  );
});

test('browser picture gives the image, address and every note in words that are not drawn', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  const words = picture.locator('figcaption');
  await expect(words).toContainText('Screenshot in a browser window at harbour.example/stays');
  await expect(words).toContainText('Note 1, 62% across and 15% down: One search bar');
  await expect(words).toContainText('Note 3, 24% across and 58% down: Rates in 40 ms');
  expect((await box(words)).width).toBeLessThanOrEqual(1);
});

// The longest text the data allows, in the scripts that take the most room.
const LONGEST = {
  latin: 'Wohnungsbaugenossenschaftsverwaltung und Rechnungsprüfung der Ferienwohnungen',
  german: 'Donaudampfschifffahrtsgesellschaftskapitänsmützenverkaufsstandverwaltung',
  japanese: '宿泊料金は合計金額で最初に表示されるため手数料の追加で驚くことがありません。必ず確認',
  thai: 'ราคารวมแสดงก่อนเสมอเพื่อไม่ให้มีค่าธรรมเนียมที่น่าแปลกใจเมื่อชำระเงินในขั้นตอนสุดท้ายของการจอง',
  word: 'x'.repeat(60),
} as const;

for (const [script, text] of Object.entries(LONGEST)) {
  test(`browser picture draws five notes of the longest ${script} text whole in the wide slot`, async ({
    mount,
    page,
  }) => {
    const long = [...text].slice(0, 60).join('');
    const picture = await draw(mount, page, {
      data: {
        ...base,
        alt: 'a'.repeat(160),
        address: [...text].slice(0, 60).join(''),
        notes: [10, 30, 50, 70, 90].map((x) => note(x, x, long)),
      },
    });

    await noError(page);
    const frame = await box(picture.getByTestId('browser-frame'));
    const root = await box(picture);
    const items = picture.getByTestId('browser-notes').locator('li');
    await expect(items).toHaveCount(5);
    for (let index = 0; index < 5; index += 1) {
      const item = await box(items.nth(index));
      expect(item.x).toBeGreaterThanOrEqual(frame.x + frame.width);
      expect(item.y).toBeGreaterThanOrEqual(root.y);
      expect(item.y + item.height).toBeLessThanOrEqual(root.y + root.height + 0.5);
      expect(item.x + item.width).toBeLessThanOrEqual(root.x + root.width + 0.5);
    }
  });
}

// The most the data allows: every text at its longest, five notes, in the script that takes the most room.
const fullest = (slot: 'image-points' | 'column') => ({
  slot,
  data: {
    ...base,
    alt: 'a'.repeat(160),
    address: 'h'.repeat(60),
    notes: [10, 30, 50, 70, 90].map((x) => note(x, x, LONGEST.japanese.slice(0, 60))),
  },
});

test('browser picture with the fullest data beside the points is refused as too much, with the page words', async ({
  mount,
  page,
}) => {
  await draw(mount, page, fullest('image-points'));

  const error = await page.getByTestId('picture-page').getAttribute('data-error');
  expect(error).toMatch(
    /^Too much for this picture: ".{1,30}" doesn't fit\. Use fewer or shorter entries, or a larger slot\.$/,
  );
});

test('browser picture with the fullest data in the column draws everything whole, the notes under the window', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fullest('column'));

  await noError(page);
  const [window, list, root] = [
    await box(picture.getByTestId('browser-frame')),
    await box(picture.getByTestId('browser-notes')),
    await box(picture),
  ];
  expect(window.y + window.height).toBeLessThanOrEqual(list.y);
  expect(list.y + list.height).toBeLessThanOrEqual(root.y + root.height);
  expect(window.x + window.width).toBeLessThanOrEqual(root.x + root.width);
  await expect(picture.getByTestId('browser-dot')).toHaveCount(5);
});

for (const slot of ['image-points', 'column'] as const) {
  test(`browser picture with three short notes in the ${slot} slot draws them under the window`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, { slot });

    await noError(page);
    const [window, list] = [
      await box(picture.getByTestId('browser-frame')),
      await box(picture.getByTestId('browser-notes')),
    ];
    expect(window.y + window.height).toBeLessThanOrEqual(list.y);
    const root = await box(picture);
    expect(list.y + list.height).toBeLessThanOrEqual(root.y + root.height);
  });
}

for (const [name, palette, surface] of [
  ['Cobalt light', 'cobalt', 'light'],
  ['Cobalt dark', 'cobalt', 'dark'],
  ['Midnight light', 'midnight', 'light'],
] as const) {
  test(`browser picture reads at 4.5 to 1 on ${name}`, async ({ mount, page }) => {
    const picture = await draw(mount, page, { palette, surface });

    await noError(page);
    const found = await textContrasts(picture);
    expect(found.length).toBeGreaterThan(6);
    for (const { text, ratio } of found) expect(ratio, text).toBeGreaterThanOrEqual(4.5);
  });
}

test('screenshot: browser picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page);
  await expect(picture).toHaveScreenshot('browser-light.png');
});

test('screenshot: browser picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, { surface: 'dark' });
  await expect(picture).toHaveScreenshot('browser-dark.png');
});

test('screenshot: browser picture with the fullest data in the column', async ({ mount, page }) => {
  const picture = await draw(mount, page, fullest('column'));
  await expect(picture).toHaveScreenshot('browser-fullest-column.png');
});

test('screenshot: browser picture in the slot beside the points', async ({ mount, page }) => {
  const picture = await draw(mount, page, { slot: 'image-points' });
  await expect(picture).toHaveScreenshot('browser-points.png');
});

test('screenshot: browser picture on Midnight with the light surface', async ({ mount, page }) => {
  const picture = await draw(mount, page, { palette: 'midnight' });
  await expect(picture).toHaveScreenshot('browser-midnight.png');
});
