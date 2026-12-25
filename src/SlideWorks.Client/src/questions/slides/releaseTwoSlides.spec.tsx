import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { ComponentProps } from 'react';
import type { SlideFinding } from '../../checks/types';
import { SlideRenderer } from '../../slides/SlideRenderer';
import { fitFixture } from '../../test-support/fixtures/fitFixtures';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { MeasureProbe } from '../../test-support/MeasureProbe';
import { QUESTION_SLIDE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

function slide<L extends 'grid' | 'guess' | 'pin'>(layout: L, slots: unknown) {
  const props = {
    slide: { number: 1, layout, part: null, deepDive: false, slots },
    deck: {
      title: 'Ship smaller',
      author: 'Sam Rivera',
      parts: [],
      deepDives: [],
      look: lookViewOf('talk', 'cobalt'),
    },
    total: 1,
    step: 0,
  } as ComponentProps<typeof SlideRenderer>;
  return <SlideRenderer {...props} />;
}

const picture = (page: Page, width: number, height: number) =>
  page.route('**/api/images/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`,
    }),
  );

// Whether everything in the slide's body is inside it.
const overflows = (page: Page) =>
  page.locator('.sw-body').evaluate(async (body) => {
    await document.fonts.ready;
    const box = body.getBoundingClientRect();
    const all = Array.from(body.querySelectorAll('*'));
    if (all.length === 0) throw new Error('the body drew nothing');
    return all.filter((element) => {
      const inner = element.getBoundingClientRect();
      return (
        inner.bottom > box.bottom + 1 ||
        inner.right > box.right + 1 ||
        inner.top < box.top - 1 ||
        inner.left < box.left - 1
      );
    }).length;
  });

test('grid draws its kicker, question, axes and ideas', async ({ mount, page }) => {
  const slots = LAYOUT_SLOTS.grid;
  await mount(slide('grid', slots));

  await expect(page.getByTestId(IDS.question)).toHaveText(slots.question);
  for (const text of [...slots.items, ...slots.x, ...slots.y]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.getByTestId(IDS.kicker)).toHaveText('2×2 grid');
});

test('grid at its fullest stays inside the body', async ({ mount, page }) => {
  await mount(slide('grid', fitFixture('gridEight').slots));

  await expect(page.locator('li')).toHaveCount(8);
  expect(await overflows(page)).toBe(0);
});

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

test('guess draws its kicker, its question and an empty body', async ({ mount, page }) => {
  await mount(slide('guess', LAYOUT_SLOTS.guess));

  await expect(page.getByTestId(IDS.kicker)).toHaveText('Guess the number');
  await expect(page.getByTestId(IDS.question)).toHaveText(LAYOUT_SLOTS.guess.question);
  await expect(page.locator('.sw-body')).toBeEmpty();
});
