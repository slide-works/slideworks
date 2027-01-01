import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/wheel';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import {
  landedWheel,
  readyWheel,
  spinningWith,
  WHEEL_KEY,
} from '../../test-support/fixtures/wheel';
import { fontsLoaded } from '../../test-support/phone';
import type { Wheel } from '../../wheel/types';
import { WheelSourceProvider } from '../../wheel/WheelSource';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';
import type { WheelSlots } from '../slots/wheel';
import { SLIDE_WHEEL_TEST_IDS as WHEEL } from '../wheel/testIds';
import { WHEEL_SLIDE_TEST_IDS as IDS } from './wheelTestIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const deck: SlideDeck = {
  title: 'Guardrails workshop',
  author: 'Sam Rivera',
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

const NAMES = [
  'Sam',
  'Alex',
  'Mira',
  'Kittipong Srisuwanwong',
  'Farah',
  'Mateo',
  'Ploy',
  'Ingrid',
  'Chidi',
  'Yuki',
  'Tomasz',
  'Lucía',
  'Wei Ling',
  'Omar',
  'Hannah',
  'Jonas',
  'Priya',
  'Malee',
  'Declan',
  'Sofia',
  'Arjun',
  'Emeka',
  'Greta',
  'Hiro',
  'Alexandra Papadopoulos',
  'Nuno',
  'Zanele',
  'Pim',
  'Rosa',
  'Viktor',
  'Aliya',
  'Bruno',
  'Carmen',
  'Dara',
  'Elif',
  'Felix',
  'Grace',
  'Hugo',
  'Isla',
  'Jamal',
  'Kenji',
  'Lena',
  'Marco',
  'Nadia',
  'Oscar',
  'Petra',
  'Rafael',
  'Suda',
  'Theo',
  'Uma',
];

const slotsOf = (entries: string[], headline = 'Who shares their check first?'): WheelSlots => ({
  headline,
  entries,
});

const TWELVE = slotsOf(NAMES.slice(0, 12));

// It "arrives" later than any performance.now(), so none of its time has passed.
const held = (wheel: Wheel): Wheel =>
  wheel.spin
    ? {
        ...wheel,
        spin: {
          ...wheel.spin,
          clock: { ...wheel.spin.clock, receivedAt: Number.MAX_SAFE_INTEGER },
        },
      }
    : wheel;

const liveOf = (count: number, over: Partial<Wheel> = {}): Wheel => ({
  ...readyWheel(),
  total: count,
  on: count,
  off: [],
  before: [],
  ...over,
});

const landedOn = (entries: string[], index: number, over: Partial<Wheel> = {}) =>
  liveOf(entries.length, { last: { index, name: entries[index]! }, ...over });

// Spinning to that entry, with this much left.
const spinningOn = (
  entries: string[],
  index: number,
  leftMs: number,
  id = 1,
  over: Partial<Wheel> = {},
) => held(spinningWith(leftMs, landedOn(entries, index, over), id));

type Drawn = {
  slots?: WheelSlots;
  // Left out, nothing live is under the slide.
  wheel?: Wheel | null;
  spin?: () => void;
  palette?: string;
};

// The whole slide, as the deck draws it. A plain function: CT only mounts components from source.
function slide({ slots = TWELVE, wheel, spin, palette = 'cobalt' }: Drawn = {}) {
  return (
    <div style={{ width: 1920, height: 1080 }}>
      <WheelSourceProvider source={wheel === undefined ? undefined : { wheel, spin }}>
        <SlideRenderer
          slide={{
            number: 3,
            layout: 'wheel',
            part: null,
            deepDive: false,
            wheel: { key: WHEEL_KEY },
            slots,
          }}
          deck={{ ...deck, look: lookViewOf('talk', palette) }}
          total={5}
          step={0}
        />
      </WheelSourceProvider>
    </div>
  );
}

// The turn's animation, stopped at that many ms.
const turnTo = (page: Page, ms: number) =>
  page.getByTestId(WHEEL.turning).evaluate((el, at) => {
    const [turn] = el.getAnimations();
    if (!turn) throw new Error('nothing turns');
    turn.pause();
    turn.currentTime = at;
  }, ms);

const turns = (page: Page) =>
  page.getByTestId(WHEEL.turning).evaluate((el) => el.getAnimations({ subtree: false }).length);

const angle = (page: Page) =>
  page.getByTestId(WHEEL.turning).evaluate((el) => {
    const { a, b } = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return Math.round((Math.atan2(b, a) * 180) / Math.PI);
  });

const middleOf = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

// Everything a person or a screen reader can be told that isn't a slice's own entry or an earlier pick.
const told = (page: Page) =>
  page.getByTestId(IDS.root).evaluate((root, skip) => {
    const copy = root.cloneNode(true) as HTMLElement;
    for (const node of copy.querySelectorAll(skip)) node.remove();
    return [copy.outerHTML, copy.textContent].join(' ');
  }, `[data-testid="${WHEEL.slice}"], [data-testid="${WHEEL.before}"]`);

test('with nothing live the whole wheel stands, with every entry', async ({ mount, page }) => {
  await mount(slide());

  await expect(page.getByTestId(IDS.headline)).toHaveText(TWELVE.headline);
  await expect(page.getByTestId(WHEEL.slice)).toHaveCount(12);
  // A long entry is two lines, so its text has no space between them.
  await expect(page.getByTestId(WHEEL.slice)).toContainText(
    TWELVE.entries.map((e) => e.split(' ')[0]!),
  );
  await expect(page.getByTestId(WHEEL.result)).toHaveText('12 on the wheel');
  await expect(page.getByRole('img', { name: 'Wheel with 12 entries' })).toBeVisible();
  await expect(page.locator('[data-wheel-spin]')).toHaveCount(0);
  expect(await turns(page)).toBe(0);
});

test('entries that aren’t a list and a headline that isn’t text draw an empty wheel', async ({
  mount,
  page,
}) => {
  const slots = { headline: { not: 'text' }, entries: 'Plan, build, learn' } as never;
  await mount(slide({ slots }));

  await expect(page.getByTestId(IDS.drawing)).toBeVisible();
  await expect(page.getByTestId(IDS.headline)).toHaveText('');
  await expect(page.getByTestId(WHEEL.slice)).toHaveCount(0);
  await expect(page.getByTestId(WHEEL.result)).toHaveCount(0);
});

test('a click spins only where the screen has a spin', async ({ mount, page }) => {
  let spins = 0;
  const component = await mount(
    slide({ wheel: readyWheel(), slots: SLOTS, spin: () => void spins++ }),
  );
  await page.locator('[data-wheel-spin]').click();
  await expect.poll(() => spins).toBe(1);
  await expect(page.getByRole('button')).toHaveCount(0);

  await component.update(slide({ wheel: readyWheel(), slots: SLOTS }));
  await expect(page.locator('[data-wheel-spin]')).toHaveCount(0);
});

for (const count of [3, 12, 50]) {
  test(`the picked slice of ${count} is level with the pointer after the turn`, async ({
    mount,
    page,
  }) => {
    const entries = NAMES.slice(0, count);
    const index = count - 2;
    await page.clock.install();
    // No land, so the turn's end is the slice's middle.
    const wheel = spinningOn(entries, index, 5000);
    wheel.spin!.land = 0;
    await mount(slide({ slots: slotsOf(entries), wheel }));
    await fontsLoaded(page);
    const pointer = await middleOf(page.getByTestId(WHEEL.pointer));
    const text = page.getByTestId(WHEEL.slice).nth(index).locator('text').first();

    await turnTo(page, 5000);
    await expect.poll(async () => Math.abs((await middleOf(text)).y - pointer.y)).toBeLessThan(6);
    expect((await middleOf(text)).x).toBeGreaterThan(700);

    // And the same once the wheel's own style has taken over.
    await page.clock.runFor(5100);
    await expect(page.getByTestId(WHEEL.picked)).toHaveText(entries[index]!);
    expect(await turns(page)).toBe(0);
    await expect.poll(async () => Math.abs((await middleOf(text)).y - pointer.y)).toBeLessThan(6);
  });
}

test('nothing names the pick before the spin is over', async ({ mount, page }) => {
  await page.clock.install();
  await mount(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 3000, 1, { before: ['Ploy'] }) }));

  await expect(page.getByTestId(WHEEL.result)).toHaveText('Spinning');
  await expect(page.getByRole('img', { name: 'Wheel, spinning' })).toBeVisible();
  const during = await told(page);
  expect(during).toContain('Wheel, spinning');
  expect(during).not.toContain('Mira');
  await expect(page.getByTestId(WHEEL.slice).and(page.locator('[class]'))).toHaveCount(0);

  await page.clock.runFor(3100);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Mira');
  await expect(page.getByRole('img', { name: 'Wheel, stopped on Mira' })).toBeVisible();
  await expect(page.getByTestId(WHEEL.slice).and(page.locator('[class]'))).toHaveCount(11);
  expect(await told(page)).toContain('Mira');
});

test('the picked slice is outlined as the wheel stops, and nothing marks it before', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  await mount(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 3000) }));
  const outline = page.getByTestId(WHEEL.outline);
  // Everything in the wheel that sets one part apart: a class on a slice, or a shape that isn't a slice's.
  const marks = () =>
    page.getByTestId(WHEEL.turning).evaluate((el) => ({
      slices: el.querySelectorAll('[data-testid="wheel-slice"]').length,
      others: el.querySelectorAll('svg > :not([data-testid="wheel-slice"]), g[class] path').length,
    }));

  await expect(page.getByTestId(WHEEL.result)).toHaveText('Spinning');
  expect(await marks()).toEqual({ slices: 12, others: 0 });
  await page.clock.runFor(2000);
  await expect(page.getByTestId(WHEEL.result)).toHaveText('Spinning');
  expect(await marks()).toEqual({ slices: 12, others: 0 });

  await page.clock.runFor(1100);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Mira');
  await expect(outline).toHaveCount(1);
  expect((await marks()).others).toBeGreaterThan(0);
  // The light line and its dark edge, both round the picked slice.
  const picked = await page.getByTestId(WHEEL.slice).nth(2).locator('path').getAttribute('d');
  const drawn = await outline.locator(':scope > path').evaluateAll((paths) =>
    paths.map((path) => ({
      d: path.getAttribute('d'),
      stroke: getComputedStyle(path).stroke,
      fill: getComputedStyle(path).fill,
    })),
  );
  expect(drawn).toEqual([
    { d: picked, stroke: await colourOf(page, '--sw-night-ink'), fill: 'none' },
    { d: picked, stroke: await colourOf(page, '--sw-night'), fill: 'none' },
  ]);
});

test('a wheel of one slice has no outline', async ({ mount, page }) => {
  const off = [...Array(12).keys()].filter((i) => i !== 9);
  await mount(slide({ wheel: landedOn(NAMES.slice(0, 12), 9, { on: 1, off }) }));

  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Yuki');
  await expect(page.getByTestId(WHEEL.slice)).toHaveCount(1);
  await expect(page.getByTestId(WHEEL.outline)).toHaveCount(0);
});

test('a re-render or a corrected clock at 2 s doesn’t restart the turn', async ({
  mount,
  page,
}) => {
  const component = await mount(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 5000) }));
  await turnTo(page, 2000);
  const before = await angle(page);

  await component.update(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 5000), spin: () => {} }));
  await component.update(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 2500), spin: () => {} }));
  await expect(page.locator('[data-wheel-spin]')).toHaveCount(1);

  const time = await page
    .getByTestId(WHEEL.turning)
    .evaluate((el) => el.getAnimations()[0]?.currentTime);
  expect(time).toBe(2000);
  expect(await angle(page)).toBe(before);
});

test('a screen that joins late is in step', async ({ mount, page }) => {
  await page.clock.install();
  await mount(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 2000) }));

  const time = await page
    .getByTestId(WHEEL.turning)
    .evaluate((el) => Number(el.getAnimations()[0]?.currentTime));
  expect(time).toBeGreaterThanOrEqual(3000);
  expect(time).toBeLessThan(4000);
});

test('a new spin right after landing starts where the wheel stands, and the same entry turns again', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const entries = NAMES.slice(0, 12);
  const component = await mount(slide({ wheel: spinningOn(entries, 2, 1000, 1, { stays: true }) }));
  await page.clock.runFor(1100);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Mira');
  const stands = await angle(page);
  expect(stands).toBe(-60);

  await page.clock.runFor(300);
  await component.update(slide({ wheel: spinningOn(entries, 2, 5000, 2, { stays: true }) }));

  await expect(page.getByTestId(WHEEL.result)).toHaveText('Spinning');
  await expect.poll(() => turns(page)).toBe(1);
  await turnTo(page, 0);
  expect(await angle(page)).toBe(stands);
});

test('a state that has landed with no spin seen stands at the result at once', async ({
  mount,
  page,
}) => {
  // The sample's entries: Noor is the second, and the third is off.
  await mount(slide({ wheel: landedWheel(), slots: slotsOf(['Sam', 'Noor', 'Ploy', 'Ben']) }));

  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Noor');
  expect(await turns(page)).toBe(0);
  // Noor is the second of the three that are on.
  expect(await angle(page)).toBe(-120);
});

test('less motion: nothing turns, and the pick shows at the same moment', async ({
  mount,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await mount(slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 5000) }));

  await expect(page.getByTestId(WHEEL.result)).toHaveText('Spinning');
  expect(await turns(page)).toBe(0);
  expect(await angle(page)).toBe(0);

  await page.clock.runFor(4000);
  await expect(page.getByTestId(WHEEL.picked)).toHaveCount(0);
  await page.clock.runFor(1100);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Mira');
});

// The slide of a translated deck: German entries, while the wheel keeps the names as they are stored.
const TOPICS = ['Flaky tests', 'Slow builds', 'Code review', 'On call'];
const GERMAN = ['Wackelige Tests', 'Langsame Builds', 'Code-Prüfung', 'Bereitschaft'];

// A token's colour as the slide has it, written the way a computed style writes it.
const colourOf = (page: Page, token: string) =>
  page.getByTestId(WHEEL.turning).evaluate((el, name) => {
    const probe = el.appendChild(document.createElement('span'));
    probe.style.color = `var(${name})`;
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, token);

// The places of the slices that are bright while others are faded.
const litSlices = (page: Page) =>
  page.getByTestId(WHEEL.slice).evaluateAll((all) => {
    const lit = all.flatMap((slice, i) => (slice.getAttribute('class') ? [] : [i]));
    return lit.length === all.length ? [] : lit;
  });

test('a translated slide turns, lands and lights the picked slice', async ({ mount, page }) => {
  await page.clock.install();
  // The stored name is the English one.
  await mount(slide({ slots: slotsOf(GERMAN), wheel: spinningOn(TOPICS, 1, 1000) }));

  await expect.poll(() => turns(page)).toBe(1);
  await page.clock.runFor(1100);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Slow builds');
  expect(await angle(page)).toBe(-90);
  await expect.poll(() => litSlices(page)).toEqual([1]);
});

test('a rename of the picked entry after landing doesn’t move the wheel', async ({
  mount,
  page,
}) => {
  const wheel = landedOn(TOPICS, 1);
  const component = await mount(slide({ slots: slotsOf(TOPICS), wheel }));
  expect(await angle(page)).toBe(-90);

  const renamed = TOPICS.map((topic, i) => (i === 1 ? 'Slow pipelines' : topic));
  await component.update(slide({ slots: slotsOf(renamed), wheel }));

  await expect(page.getByTestId(WHEEL.slice).nth(1)).toHaveText('Slow pipelines');
  expect(await angle(page)).toBe(-90);
  expect(await litSlices(page)).toEqual([1]);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Slow builds');
});

test('a pick whose place the slide no longer has lights none and doesn’t move the wheel', async ({
  mount,
  page,
}) => {
  const wheel = landedOn(TOPICS, 3);
  const component = await mount(slide({ slots: slotsOf(TOPICS), wheel }));
  expect(await angle(page)).toBe(90);

  await component.update(slide({ slots: slotsOf(TOPICS.slice(0, 3)), wheel }));

  await expect(page.getByTestId(WHEEL.slice)).toHaveCount(3);
  expect(await angle(page)).toBe(90);
  expect(await litSlices(page)).toEqual([]);
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('On call');
});

// The result's line height, in sizes of its font.
const leading = (page: Page) =>
  page.getByTestId(WHEEL.picked).evaluate((el) => {
    const { fontSize, lineHeight } = getComputedStyle(el);
    return Math.round((parseFloat(lineHeight) / parseFloat(fontSize)) * 100) / 100;
  });

test('a Thai result on two lines has room between them', async ({ mount, page }) => {
  const entries = ['ผู้รู้ปู่กู้ดูอยู่ปู่รู้ ที่นี่ปี่ชี้ที่นี่ ผู้ใหญ่รู้อยู่ที่นี่', 'Sam'];
  const component = await mount(slide({ slots: slotsOf(entries), wheel: landedOn(entries, 0) }));
  await fontsLoaded(page);
  expect(await leading(page)).toBe(1.3);
  const lines = await page.getByTestId(WHEEL.picked).evaluate((el) => {
    const { height } = el.getBoundingClientRect();
    return Math.round(height / parseFloat(getComputedStyle(el).lineHeight));
  });
  expect(lines).toBe(2);

  await component.update(slide({ slots: slotsOf(entries), wheel: landedOn(entries, 1) }));
  await expect(page.getByTestId(WHEEL.picked)).toHaveText('Sam');
  expect(await leading(page)).toBe(1.06);
});

test('a long name is whole on a wheel of 30', async ({ mount, page }) => {
  await mount(slide({ slots: slotsOf(NAMES.slice(0, 30)), wheel: liveOf(30) }));
  await fontsLoaded(page);

  const text = page.getByTestId(WHEEL.slice).nth(24).locator('text');
  await expect(text).toHaveText('Alexandra Papadopoulos');
  expect(Number(await text.getAttribute('font-size'))).toBeGreaterThanOrEqual(22);
});

test('the number on the wheel stands out', async ({ mount, page }) => {
  await mount(slide({ wheel: readyWheel(), slots: SLOTS }));

  const number = page.getByTestId(WHEEL.result).locator('b');
  await expect(number).toHaveText(String(readyWheel().on));
  await expect(number).toHaveCSS('font-weight', '700');
  const headline = await page
    .getByTestId(IDS.headline)
    .evaluate((el) => getComputedStyle(el).color);
  await expect(number).toHaveCSS('color', headline);
});

// The awkward entries: no space, wide capitals, Thai and an emoji.
const AWKWARD = [
  'Supercalifragilisticexpialidocious-names',
  'W'.repeat(40),
  'ใครจะเป็นคนเริ่มตรวจสอบงานของเราก่อน',
  '🎉 Party planning',
  'Sam Rivera',
  'Alex Chen',
];

for (const [index, name] of AWKWARD.slice(0, 3).entries()) {
  test(`a hard entry stays in its slice and is written in full beside it: ${index}`, async ({
    mount,
    page,
  }) => {
    await mount(slide({ slots: slotsOf(AWKWARD), wheel: landedOn(AWKWARD, index) }));
    await fontsLoaded(page);

    const picked = page.getByTestId(WHEEL.picked);
    await expect(picked).toHaveText(name);
    await expect
      .poll(async () => {
        const box = (await picked.boundingBox())!;
        return (
          box.x >= 1110 && box.x + box.width <= 1830.5 && box.y >= 405 && box.y + box.height <= 676
        );
      })
      .toBe(true);
    // No entry is longer on its slice than the room from near the hub to the rim.
    await expect
      .poll(() =>
        page
          .getByTestId(WHEEL.slice)
          .locator('text')
          .evaluateAll((all) =>
            Math.max(...all.map((t) => (t as SVGTextElement).getComputedTextLength())),
          ),
      )
      .toBeLessThanOrEqual(332);
  });
}

const shot = async (page: Page, name: string) => {
  await fontsLoaded(page);
  // The outline fades in, and animations are left running here for the sake of the turn.
  await page
    .getByTestId(WHEEL.outline)
    .evaluateAll((all) =>
      Promise.all(all.flatMap((el) => el.getAnimations()).map((fade) => fade.finished)),
    );
  await expect(page).toHaveScreenshot(name, { animations: 'allow' });
};

test('screenshot: ready', async ({ mount, page }) => {
  await mount(slide({ wheel: liveOf(12) }));
  await shot(page, 'wheel-ready.png');
});

test('screenshot: spinning at a set time', async ({ mount, page }) => {
  await mount(
    slide({ wheel: spinningOn(NAMES.slice(0, 12), 2, 5000, 1, { before: ['Ploy', 'Alex'] }) }),
  );
  await turnTo(page, 2000);
  await shot(page, 'wheel-spinning.png');
});

test('screenshot: landed', async ({ mount, page }) => {
  await mount(slide({ wheel: landedOn(NAMES.slice(0, 12), 0, { before: ['Ploy', 'Alex'] }) }));
  await shot(page, 'wheel-landed.png');
});

test('screenshot: one left', async ({ mount, page }) => {
  const off = [...Array(12).keys()].filter((i) => i !== 9);
  const wheel = landedOn(NAMES.slice(0, 12), 9, {
    on: 1,
    off,
    before: ['Tomasz', 'Farah', 'Lucía'],
  });
  await mount(slide({ wheel }));
  await shot(page, 'wheel-one-left.png');
});

test('screenshot: 50 names', async ({ mount, page }) => {
  const wheel = landedOn(NAMES, 24, { before: ['Omar', 'Pim', 'Greta', 'Uma'] });
  await mount(slide({ slots: slotsOf(NAMES, 'Who goes next?'), wheel }));
  await shot(page, 'wheel-fifty.png');
});

test('screenshot: a long topic in the ember palette', async ({ mount, page }) => {
  const topics = [
    'Flaky tests',
    'Who approves an agent’s pull request?',
    'Secrets in prompts',
    'Slow builds',
    'Rules nobody follows',
    'Reviewing 2,000 changed lines',
  ];
  const wheel = landedOn(topics, 1, { before: ['Slow builds'] });
  await mount(
    slide({ slots: slotsOf(topics, 'What do we talk about next?'), wheel, palette: 'ember' }),
  );
  await shot(page, 'wheel-topics-ember.png');
});
