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

test('browser picture with the fullest data in the column is refused as too much, with the page words', async ({
  mount,
  page,
}) => {
  await draw(mount, page, fullest('column'));

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /^Too much for this picture: ".{1,30}" doesn't fit\. Use fewer or shorter entries, or a larger slot\.$/,
  );
});

for (const count of [2, 3]) {
  test(`browser picture with ${count} short notes in the column draws a screenshot of at least 240 px`, async ({
    mount,
    page,
  }) => {
    const notes = [note(30, 30, 'Search'), note(60, 50, 'Price'), note(40, 70, 'Rates')].slice(
      0,
      count,
    );
    const picture = await draw(mount, page, { slot: 'column', data: { ...base, notes } });

    await noError(page);
    expect((await box(picture.locator('img'))).height).toBeGreaterThanOrEqual(240);
    await expect(picture.getByTestId('browser-dot')).toHaveCount(count);
    const [window, list, root] = [
      await box(picture.getByTestId('browser-frame')),
      await box(picture.getByTestId('browser-notes')),
      await box(picture),
    ];
    expect(window.y + window.height).toBeLessThanOrEqual(list.y);
    expect(list.y + list.height).toBeLessThanOrEqual(root.y + root.height);
  });
}

test('browser picture reserves only the room the notes need and centres the window and the notes as one group', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  await noError(page);
  const [window, list, root] = [
    await box(picture.getByTestId('browser-frame')),
    await box(picture.getByTestId('browser-notes')),
    await box(picture),
  ];
  expect(list.width).toBeLessThan(400);
  const left = window.x - root.x;
  const right = root.x + root.width - (list.x + list.width);
  expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
  for (const item of await picture.getByTestId('browser-notes').locator('li').all())
    expect((await box(item)).width).toBeLessThanOrEqual(list.width);
});

test('browser picture keeps the third window dot at least 16 px from the address', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  await noError(page);
  const third = await box(
    picture.getByTestId('browser-frame').locator('span[aria-hidden] > i').nth(2),
  );
  const address = await box(picture.getByTestId('browser-address'));
  expect(address.x - (third.x + third.width)).toBeGreaterThanOrEqual(16);
});

const row = (xs: number[], y: number) => xs.map((x, index) => note(x, y, `Icon ${index + 1}`));

const inOrderAndApart = async (picture: Locator, along: 'x' | 'y', strict: boolean) => {
  const dots = picture.getByTestId('browser-dot');
  const found = [];
  for (let index = 0; index < (await dots.count()); index += 1)
    found.push(await centre(dots.nth(index)));
  for (let index = 1; index < found.length; index += 1)
    expect(found[index]![along], `dot ${index + 1} is after dot ${index}`)[
      strict ? 'toBeGreaterThan' : 'toBeGreaterThanOrEqual'
    ](found[index - 1]![along] - (strict ? 0 : 0.5));
  for (let a = 0; a < found.length; a += 1)
    for (let b = a + 1; b < found.length; b += 1)
      expect(
        Math.hypot(found[a]!.x - found[b]!.x, found[a]!.y - found[b]!.y),
        `dots ${a + 1} and ${b + 1}`,
      ).toBeGreaterThanOrEqual(44 - 0.5);
};

test('browser picture keeps five icons 2 percent apart in order, left to right, and apart', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    data: { ...base, notes: row([10, 12, 14, 16, 18], 6) },
  });

  await noError(page);
  await expect(picture.getByTestId('browser-dot')).toHaveText(['1', '2', '3', '4', '5']);
  await inOrderAndApart(picture, 'x', true);
});

for (const slot of ['image', 'column'] as const) {
  test(`browser picture keeps three icons 1.5 percent apart in order in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, {
      slot,
      data: { ...base, notes: row([70, 71.5, 73], 5) },
    });

    await noError(page);
    await inOrderAndApart(picture, 'x', true);
  });
}

test('browser picture keeps a menu of five down a small crop in order, top to bottom, apart and whole', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    picture: { name: 'grid', width: 640, height: 300 },
    data: { ...base, notes: [15, 32, 50, 67, 85].map((y) => note(20, y, `Item ${y}`)) },
  });

  await noError(page);
  await inOrderAndApart(picture, 'y', false);
  const image = await box(picture.locator('img'));
  const dots = picture.getByTestId('browser-dot');
  for (let index = 0; index < 5; index += 1) {
    const dot = await box(dots.nth(index));
    expect(dot.x).toBeGreaterThanOrEqual(image.x - 0.5);
    expect(dot.y).toBeGreaterThanOrEqual(image.y - 0.5);
    expect(dot.x + dot.width).toBeLessThanOrEqual(image.x + image.width + 0.5);
    expect(dot.y + dot.height).toBeLessThanOrEqual(image.y + image.height + 0.5);
  }
});

test("browser picture draws each moved dot's line over the dots, so a crowd of five still shows which mark each number names", async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    picture: { name: 'grid', width: 640, height: 300 },
    data: { ...base, notes: [15, 32, 50, 67, 85].map((y) => note(20, y, `Item ${y}`)) },
  });

  await noError(page);
  const lines = picture.getByTestId('browser-leader').locator('line');
  const count = await lines.count();
  // A line (its halo and its core) for most of the five dots.
  expect(count).toBeGreaterThanOrEqual(6);
  for (let index = 0; index < count; index += 1) {
    const middle = await lines.nth(index).evaluate((line) => {
      const at = line.getBoundingClientRect();
      const x = at.x + at.width / 2;
      const y = at.y + at.height / 2;
      const top = document.elementsFromPoint(x, y)[0]!;
      return {
        drawing: top.closest('svg') !== null,
        dot: top.closest('[data-testid="browser-dot"]') !== null,
      };
    });
    // The first thing at the middle of a line is the drawing of the lines, not the dot the line runs over.
    expect(middle).toEqual({ drawing: true, dot: false });
  }
});

test("browser picture keeps every note's line and mark clear of the other dots' numbers when five icons sit 2 percent apart", async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    data: { ...base, address: 'harbour.example/stays', notes: row([10, 12, 14, 16, 18], 6) },
  });

  await noError(page);
  const clear = await picture.evaluate((root) => {
    const at = (el: Element) => {
      const b = el.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const dots = [...root.querySelectorAll('[data-testid="browser-dot"]')].map(at);
    const near = (
      p: { x: number; y: number },
      a: { x: number; y: number },
      b: { x: number; y: number },
    ) => {
      const len = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t =
        len === 0
          ? 0
          : Math.min(Math.max(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len, 0), 1);
      return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
    };
    const least: number[] = [];
    for (const leader of root.querySelectorAll('[data-testid="browser-leader"]')) {
      const m = at(leader.querySelector('circle')!);
      const line = leader.querySelector('line');
      const origin = line?.ownerSVGElement?.getBoundingClientRect();
      const ends =
        line && origin
          ? [
              {
                x: origin.x + Number(line.getAttribute('x1')),
                y: origin.y + Number(line.getAttribute('y1')),
              },
              {
                x: origin.x + Number(line.getAttribute('x2')),
                y: origin.y + Number(line.getAttribute('y2')),
              },
            ]
          : undefined;
      for (const dot of dots) {
        if (ends !== undefined && Math.hypot(dot.x - ends[0]!.x, dot.y - ends[0]!.y) <= 13.5)
          continue;
        least.push(Math.hypot(dot.x - m.x, dot.y - m.y) - 5);
        if (ends !== undefined) least.push(near(dot, ends[0]!, ends[1]!));
      }
    }
    return { count: dots.length, least: Math.min(...least) };
  });
  expect(clear.count).toBe(5);
  expect(clear.least).toBeGreaterThanOrEqual(13 - 0.5);
});

test('browser picture draws a line from a dot that was moved far to a mark at the place it names, and none for a dot in place', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    picture: { name: 'grid', width: 1600, height: 1000 },
    data: { ...base, notes: [...row([40, 41, 42], 50), note(90, 90, 'Alone')] },
  });

  await noError(page);
  const leaders = picture.getByTestId('browser-leader');
  expect(await leaders.count()).toBeGreaterThan(0);
  const image = await box(picture.locator('img'));
  const mark = await box(leaders.first().locator('circle'));
  expect(mark.x + mark.width / 2).toBeCloseTo(image.x + image.width * 0.4, 0);
  expect(mark.y + mark.height / 2).toBeCloseTo(image.y + image.height * 0.5, 0);
  const alone = await centre(picture.getByTestId('browser-dot').nth(3));
  expect(alone.x).toBeCloseTo(image.x + image.width * 0.9, 0);
});

for (const surface of ['light', 'dark'] as const) {
  test(`browser picture rings the dots in the on-accent colour on a ${surface} slide`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, { surface });

    await noError(page);
    const [ring, fill] = await picture
      .getByTestId('browser-dot')
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.borderTopColor, style.backgroundColor];
      });
    const onAccent = await picture.evaluate((root) => {
      const probe = document.createElement('div');
      probe.style.color = 'var(--sw-on-accent)';
      root.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    expect(ring).toBe(onAccent);
    expect(ring).not.toBe(fill);
  });
}

test('browser picture says the numbers do not fit apart on an image with too little room, in those words', async ({
  mount,
  page,
}) => {
  await draw(mount, page, {
    picture: { name: 'grid', width: 200, height: 200 },
    data: { ...base, notes: [10, 30, 50, 70, 90].map((y) => note(20, y, 'Item')) },
  });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    "Rendering failed: data.notes: the numbers don't fit apart on this screenshot: use fewer notes or a taller crop",
  );
});

test('browser picture says an image under 160 px on a side is too small to show, in those words', async ({
  mount,
  page,
}) => {
  await draw(mount, page, {
    picture: { name: 'grid', width: 640, height: 64 },
    data: { ...base, image: 'harbour-stays.png' },
  });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'Rendering failed: images: "harbour-stays.png" is too small to show (640x64): use one at least 160 px on each side',
  );
});

test('browser picture draws five notes of 60 W and M whole in the wide slot, ', async ({
  mount,
  page,
}) => {
  const long = 'WM'.repeat(30);
  const picture = await draw(mount, page, {
    data: { ...base, notes: [10, 30, 50, 70, 90].map((x) => note(x, x, long)) },
  });

  await noError(page);
  const [list, root] = [await box(picture.getByTestId('browser-notes')), await box(picture)];
  expect(list.y).toBeGreaterThanOrEqual(root.y);
  expect(list.y + list.height).toBeLessThanOrEqual(root.y + root.height);
  expect(
    await picture.getByTestId('browser-notes').evaluate((el) => getComputedStyle(el).height),
  ).not.toBe('');
});

test('browser picture draws an address of 60 W and M in the column with its grey field whole inside the bar', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    slot: 'column',
    data: { ...base, address: 'WM'.repeat(30), notes: [note(50, 50, 'One')] },
  });

  await noError(page);
  const [field, frame] = [
    await box(picture.getByTestId('browser-address')),
    await box(picture.getByTestId('browser-frame')),
  ];
  expect(field.y).toBeGreaterThanOrEqual(frame.y);
  const bar = await box(picture.getByTestId('browser-frame').locator('> div').first());
  expect(field.y + field.height).toBeLessThanOrEqual(bar.y + bar.height);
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

test('screenshot: browser picture in the column with three notes', async ({ mount, page }) => {
  const picture = await draw(mount, page, {
    slot: 'column',
    data: { ...base, address: 'harbour.example/stays', notes: sample.data.notes as never },
  });
  await expect(picture).toHaveScreenshot('browser-column.png');
});

test('screenshot: browser picture with five icons in a row', async ({ mount, page }) => {
  const picture = await draw(mount, page, {
    data: { ...base, address: 'harbour.example/stays', notes: row([10, 12, 14, 16, 18], 6) },
  });
  await expect(picture).toHaveScreenshot('browser-five-in-a-row.png');
});

test('screenshot: browser picture with a menu of five on a small crop', async ({ mount, page }) => {
  const picture = await draw(mount, page, {
    picture: { name: 'grid', width: 640, height: 300 },
    data: { ...base, notes: [15, 32, 50, 67, 85].map((y) => note(20, y, `Item ${y}`)) },
  });
  await expect(picture).toHaveScreenshot('browser-menu.png');
});

test('screenshot: browser picture in the slot beside the points', async ({ mount, page }) => {
  const picture = await draw(mount, page, { slot: 'image-points' });
  await expect(picture).toHaveScreenshot('browser-points.png');
});

test('screenshot: browser picture on Midnight with the light surface', async ({ mount, page }) => {
  const picture = await draw(mount, page, { palette: 'midnight' });
  await expect(picture).toHaveScreenshot('browser-midnight.png');
});
