import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import {
  pausedWith,
  runningWith,
  slideTimer,
  upCountdown,
} from '../../test-support/fixtures/countdown';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { CountdownSourceProvider } from '../CountdownSource';
import type { Countdown, SlideTimer } from '../types';
import { SLIDE_COUNTDOWN_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const MINUTE = 60_000;
// 24 capitals, the longest label the server takes, and wide ones.
const WIDE_LABEL = 'WORKSHOP MORNING LAB ONE';

// A clock that stands still: it "arrives" later than any performance.now(), so none of its time has passed.
const held = (countdown: Countdown): Countdown => ({
  ...countdown,
  clock: countdown.clock && { ...countdown.clock, receivedAt: Number.MAX_SAFE_INTEGER },
});

const running = (leftMs: number, over: Partial<Countdown> = {}) => held(runningWith(leftMs, over));
const paused = (leftMs: number, over: Partial<Countdown> = {}) => pausedWith(leftMs, over);

type Drawn = {
  // The presentation's countdown; left out, nothing live is under the slide.
  countdown?: Countdown | null;
  timer?: SlideTimer | undefined;
  palette?: string;
  dark?: boolean;
  still?: boolean;
  kicker?: string;
  headline?: string;
};

// A bullets slide with the sample timer. A plain function: CT only mounts components from source.
function slide({ countdown, palette = 'cobalt', dark, still, kicker, headline, ...rest }: Drawn) {
  const timer = 'timer' in rest ? rest.timer : slideTimer();
  const slots = {
    ...LAYOUT_SLOTS.bullets,
    kicker: kicker ?? 'Lab time',
    headline: headline ?? 'Write the check before the agent runs',
  };
  return (
    <CountdownSourceProvider
      source={countdown === undefined ? undefined : { countdown, settled: true }}
    >
      <SlideRenderer
        slide={
          {
            number: 3,
            layout: 'bullets',
            part: null,
            deepDive: false,
            surface: dark ? 'dark' : null,
            timer,
            slots,
          } as RenderableSlide
        }
        deck={{
          title: 'Guardrails workshop',
          author: 'Sam Rivera',
          parts: [],
          deepDives: [],
          look: lookViewOf('talk', palette),
        }}
        total={8}
        step={99}
        still={still}
      />
    </CountdownSourceProvider>
  );
}

const ring = (page: Page) => page.getByTestId(IDS.ring);
const arc = (page: Page) => ring(page).locator('circle').nth(1);
const share = async (page: Page) =>
  Number((await arc(page).getAttribute('stroke-dasharray'))!.split(' ')[0]);
const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;
// What a token or a colour comes to on the slide.
const colour = (page: Page, value: string) =>
  page.getByTestId('slide-3').evaluate((root, wanted) => {
    const probe = root.querySelector('.sw-frame')!.appendChild(document.createElement('i'));
    probe.style.color = wanted;
    const drawn = getComputedStyle(probe).color;
    probe.remove();
    return drawn;
  }, value);
const style = (page: Page, testId: string, property: string) =>
  page
    .getByTestId(testId)
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
const stroke = (page: Page, at: number) =>
  ring(page)
    .locator('circle')
    .nth(at)
    .evaluate((circle) => getComputedStyle(circle).stroke);
const pulse = (page: Page) =>
  ring(page)
    .locator('svg')
    .evaluate((svg) => getComputedStyle(svg.parentElement!).animationName !== 'none');

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('still draws a full ring with the full time and the label', async ({ mount, page }) => {
  await mount(slide({}));

  await expect(ring(page)).toHaveAttribute('data-phase', 'still');
  await expect(ring(page)).toHaveAccessibleName('Countdown, 25:00 left, Lab 1');
  await expect(ring(page)).toHaveRole('img');
  await expect(page.getByTestId(IDS.time)).toHaveText('25:00');
  await expect(page.getByTestId(IDS.line)).toHaveText('Lab 1');
  expect(await share(page)).toBe(100);
  expect(await stroke(page, 1)).toBe(await colour(page, 'var(--sw-accent)'));
});

test('150 px at the top right of the content box, the line centred under it', async ({
  mount,
  page,
}) => {
  await mount(slide({}));
  await fontsLoaded(page);

  const face = await box(page, IDS.ring);
  expect([face.x + face.width, face.y, face.width, face.height]).toEqual([1800, 158, 150, 150]);
  const line = await box(page, IDS.line);
  expect(line.x + line.width / 2).toBeCloseTo(face.x + face.width / 2, 0);
  expect(line.y).toBe(face.y + 158);
  expect(await style(page, IDS.time, 'font-size')).toBe('40px');
  expect(await style(page, IDS.line, 'font-size')).toBe('22px');
});

test('a timer not started is ready, with the full time', async ({ mount, page }) => {
  await mount(
    slide({ countdown: { ...paused(25 * MINUTE), state: 'ready', limitMs: 25 * MINUTE } }),
  );

  await expect(ring(page)).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByTestId(IDS.time)).toHaveText('25:00');
  await expect(page.getByTestId(IDS.line)).toHaveText('Lab 1');
  expect(await share(page)).toBe(100);
});

test('running empties the ring', async ({ mount, page }) => {
  await mount(slide({ countdown: running(18 * MINUTE + 42_000, { limitMs: 25 * MINUTE }) }));

  await expect(ring(page)).toHaveAttribute('data-phase', 'running');
  await expect(ring(page)).toHaveAccessibleName('Countdown, 18:42 left, Lab 1');
  await expect(page.getByTestId(IDS.time)).toHaveText('18:42');
  await expect(page.getByTestId(IDS.line)).toHaveText('Lab 1');
  expect(await share(page)).toBeCloseTo(74.8, 1);
});

test('paused is grey and says so after the label', async ({ mount, page }) => {
  await mount(slide({ countdown: paused(12 * MINUTE + 8000, { limitMs: 25 * MINUTE }) }));

  await expect(ring(page)).toHaveAccessibleName('Countdown, 12:08 left, Lab 1, paused');
  await expect(page.getByTestId(IDS.line)).toHaveText('Lab 1 · paused');
  await expect(page.getByTestId(IDS.state)).toHaveText('paused');
  expect(await stroke(page, 1)).toBe(await colour(page, 'var(--sw-muted)'));
});

test('the last minute is orange and says so', async ({ mount, page }) => {
  await mount(slide({ countdown: running(47_000, { limitMs: 25 * MINUTE }) }));

  await expect(ring(page)).toHaveAttribute('data-phase', 'last');
  await expect(page.getByTestId(IDS.time)).toHaveText('0:47');
  await expect(page.getByTestId(IDS.line)).toHaveText('Lab 1 · last minute');
  expect(await stroke(page, 1)).toBe(await colour(page, 'var(--sw-warn)'));
});

for (const [warnMs, words] of [
  [5 * MINUTE, 'last 5 minutes'],
  [10_000, 'last 10 seconds'],
] as const) {
  test(`the words follow when it turns orange: ${words}`, async ({ mount, page }) => {
    await mount(slide({ countdown: running(8000, { warnMs }) }));

    await expect(page.getByTestId(IDS.state)).toHaveText(words);
  });
}

test('up is a red disc that says Time’s up, over the label', async ({ mount, page }) => {
  await mount(slide({ countdown: held(upCountdown()) }));
  await fontsLoaded(page);

  await expect(ring(page)).toHaveAttribute('data-phase', 'up');
  await expect(ring(page)).toHaveAccessibleName('Countdown, 0:00 left, Lab 1, Time’s up');
  await expect(page.getByTestId(IDS.time)).toHaveText('Time’s up');
  await expect(page.getByTestId(IDS.line)).toHaveText('Lab 1');
  await expect(ring(page).locator('circle')).toHaveCount(1);
  expect(
    await page
      .getByTestId(IDS.time)
      .evaluate((b) => getComputedStyle(b.firstElementChild!).fontSize),
  ).toBe('31px');
  expect(await style(page, IDS.time, 'color')).toBe('rgb(255, 255, 255)');
  const disc = await ring(page)
    .locator('circle')
    .evaluate((circle) => getComputedStyle(circle).fill);
  expect(disc).toBe('rgb(185, 28, 28)');
});

test('pulses three times when it sees zero happen', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: running(1000) }));
  expect(await pulse(page)).toBe(false);

  await view.update(slide({ countdown: running(0) }));

  await expect(ring(page)).toHaveAttribute('data-phase', 'up');
  expect(await pulse(page)).toBe(true);
  const runs = await ring(page)
    .locator('svg')
    .evaluate((svg) => getComputedStyle(svg.parentElement!).animationIterationCount);
  expect(runs).toBe('3');
});

test('does not pulse on a slide drawn at zero', async ({ mount, page }) => {
  await mount(slide({ countdown: held(upCountdown()) }));

  await expect(ring(page)).toHaveAttribute('data-phase', 'up');
  expect(await pulse(page)).toBe(false);
});

test('does not pulse when another slide’s zero becomes its own', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: { ...running(1000), key: 'another' } }));
  await expect(ring(page)).toHaveAttribute('data-phase', 'still');

  await view.update(slide({ countdown: running(0) }));

  await expect(ring(page)).toHaveAttribute('data-phase', 'up');
  expect(await pulse(page)).toBe(false);
});

test('a countdown that runs out while the slide is hidden is drawn up when it shows', async ({
  mount,
  page,
}) => {
  // As the player's stack hides a slide it isn't showing (PlayerSlide).
  const stacked = (visible: boolean, countdown: Countdown) => (
    <div style={{ visibility: visible ? 'visible' : 'hidden', opacity: visible ? 1 : 0 }}>
      {slide({ countdown })}
    </div>
  );
  const view = await mount(stacked(false, running(1000)));
  await view.update(stacked(false, running(0)));
  await view.update(stacked(true, running(0)));

  await expect(ring(page)).toHaveAttribute('data-phase', 'up');
  await expect(page.getByTestId(IDS.time)).toBeVisible();
  const headline = await box(page, 'bullets-headline');
  expect(headline.x + headline.width).toBeLessThanOrEqual(120 + 1240);
});

// Installed and then paused: the page's clock moves only by runFor, however slow the runner is.
const holdClock = async (page: Page) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
};

test('counts down by itself and empties smoothly', async ({ mount, page }) => {
  await holdClock(page);
  const receivedAt = await page.evaluate(() => performance.now());
  const countdown = runningWith(30_000, { limitMs: MINUTE, warnMs: 10_000 });
  await mount(slide({ countdown: { ...countdown, clock: { ...countdown.clock!, receivedAt } } }));
  await page.clock.runFor(100);
  const first = await share(page);

  await page.clock.runFor(400);
  expect(await share(page)).toBeLessThan(first);
});

test('the ring steps once a second under reduced motion, and never pulses', async ({
  mount,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await holdClock(page);
  const receivedAt = await page.evaluate(() => performance.now());
  const countdown = runningWith(3000, { limitMs: MINUTE, warnMs: 5000 });
  await mount(slide({ countdown: { ...countdown, clock: { ...countdown.clock!, receivedAt } } }));
  await page.clock.runFor(100);
  const first = await share(page);

  await page.clock.runFor(400);
  expect(await share(page)).toBe(first);

  await page.clock.runFor(1000);
  expect(await share(page)).toBeLessThan(first);

  await page.clock.runFor(3000);
  await expect(ring(page)).toHaveAttribute('data-phase', 'up');
  expect(await pulse(page)).toBe(false);
});

test('without a label the line holds the state alone, or is not drawn', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: running(5 * MINUTE, { label: undefined }) }));
  await expect(ring(page)).toHaveAccessibleName('Countdown, 5:00 left');
  await expect(page.getByTestId(IDS.line)).toHaveCount(0);

  await view.update(slide({ countdown: paused(5 * MINUTE, { label: undefined }) }));

  await expect(page.getByTestId(IDS.line)).toHaveText('paused');
});

test('a long label is cut, never the state', async ({ mount, page }) => {
  await mount(slide({ countdown: running(47_000, { label: WIDE_LABEL }) }));
  await fontsLoaded(page);

  await expect(page.getByTestId(IDS.line)).toHaveText(`${WIDE_LABEL} · last minute`);
  const line = await box(page, IDS.line);
  expect(line.width).toBeLessThanOrEqual(310);
  const state = await box(page, IDS.state);
  expect(state.x + state.width).toBeLessThanOrEqual(line.x + line.width + 0.5);
  const cut = await page.getByTestId(IDS.label).evaluate((label) => ({
    overflows: label.scrollWidth > label.clientWidth,
    ellipsis: getComputedStyle(label).textOverflow,
  }));
  expect(cut).toEqual({ overflows: true, ellipsis: 'ellipsis' });
});

test('five digits stay inside the ring', async ({ mount, page }) => {
  const view = await mount(slide({}));
  await fontsLoaded(page);
  for (const minutes of [20, 25, 40, 59]) {
    await view.update(slide({ timer: { ...slideTimer(), limitMs: minutes * MINUTE } }));
    await expect(page.getByTestId(IDS.time)).toHaveText(`${minutes}:00`);
    const width = await page.getByTestId(IDS.time).evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().width;
    });
    // The hole is 114 px across.
    expect(width, `${minutes}:00`).toBeLessThan(110);
  }
});

test('from one hour the digits are smaller and stay inside the ring', async ({ mount, page }) => {
  await mount(slide({ countdown: running(85 * MINUTE, { limitMs: 90 * MINUTE }) }));
  await fontsLoaded(page);

  await expect(page.getByTestId(IDS.time)).toHaveText('1:25:00');
  expect(await style(page, IDS.time, 'font-size')).toBe('28px');
  const width = await page.getByTestId(IDS.time).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().width;
  });
  // The hole is 114 px across.
  expect(width).toBeLessThan(114);
});

test('a cleared countdown draws nothing and nothing moves', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: running(MINUTE * 5) }));
  await fontsLoaded(page);
  const before = await box(page, 'bullets-headline');
  const body = (await page.locator('.sw-body').boundingBox())!;

  await view.update(slide({ countdown: null }));

  await expect(ring(page)).toHaveCount(0);
  expect(await box(page, 'bullets-headline')).toEqual(before);
  expect(await page.locator('.sw-body').boundingBox()).toEqual(body);
});

test('on a one-line headline without a kicker the body still starts under the ring', async ({
  mount,
  page,
}) => {
  await mount(slide({ kicker: '', headline: 'Lab 1' }));
  await fontsLoaded(page);

  // 150 + 180 + 46.
  expect((await page.locator('.sw-body').boundingBox())!.y).toBe(376);
});

test('a slide without a timer has no wrapper', async ({ mount, page }) => {
  await mount(slide({ timer: undefined }));

  await expect(ring(page)).toHaveCount(0);
  // The kicker and headline are flow children of the layout's root, with the body after them.
  const parent = await page
    .getByTestId('bullets-headline')
    .evaluate((headline) => headline.parentElement!.getAttribute('data-testid'));
  expect(parent).toBe('layout-bullets');
  expect(await style(page, 'bullets-headline', 'max-width')).toBe('1560px');
});

test('a timer given or taken while the slide is up fits the headline again', async ({
  mount,
  page,
}) => {
  const headline =
    'Write the check before the agent runs, then keep it in version control with the code';
  const view = await mount(slide({ headline, timer: undefined }));
  await fontsLoaded(page);
  const size = async () => parseFloat(await style(page, 'bullets-headline', 'font-size'));
  const lines = async () =>
    Math.round((await box(page, 'bullets-headline')).height / (1.08 * (await size())));
  const wide = await size();

  await view.update(slide({ headline }));

  await expect(ring(page)).toBeVisible();
  expect(await size()).toBeLessThan(wide);
  expect(await lines()).toBeLessThanOrEqual(2);

  await view.update(slide({ headline, timer: undefined }));

  expect(await size()).toBe(wide);
});

test('text on a dark surface is the surface’s muted colour', async ({ mount, page }) => {
  await mount(slide({ dark: true }));

  expect(await style(page, IDS.line, 'color')).toBe(await colour(page, 'var(--sw-night-2)'));
  expect(await style(page, IDS.time, 'color')).toBe(await colour(page, 'var(--sw-night-ink)'));
});

test('forced colours keep the ring and the words', async ({ mount, page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  const view = await mount(slide({ countdown: running(5 * MINUTE) }));
  const canvasText = await colour(page, 'CanvasText');
  expect(await stroke(page, 1)).toBe(canvasText);
  expect(await stroke(page, 0)).toBe(await colour(page, 'GrayText'));

  await view.update(slide({ countdown: paused(5 * MINUTE) }));
  await expect(ring(page)).toHaveAttribute('data-phase', 'paused');
  expect(await stroke(page, 1)).toBe(canvasText);

  await view.update(slide({ countdown: running(47_000) }));
  await expect(ring(page)).toHaveAttribute('data-phase', 'last');
  expect(await stroke(page, 1)).toBe(canvasText);

  await view.update(slide({ countdown: running(0) }));

  expect(await stroke(page, 0)).toBe(canvasText);
  const disc = await ring(page)
    .locator('circle')
    .evaluate((circle) => getComputedStyle(circle).fill);
  expect(disc).toBe(await colour(page, 'Canvas'));
});

// The languages of the catalogue: the words under the ring and in it, in each.
const LANGUAGES = [
  'en',
  'de',
  'es',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nl',
  'pt',
  'th',
  'vi',
  'zh-Hans',
  'zh-Hant',
];

for (const lang of LANGUAGES) {
  test(`the words fit under and in the ring: ${lang}`, async ({ mount, page }) => {
    const states: [string, Countdown][] = [
      ['paused', paused(5 * MINUTE, { label: WIDE_LABEL })],
      ['minute', running(1000, { label: WIDE_LABEL })],
      ['minutes', running(1000, { label: WIDE_LABEL, warnMs: 180 * MINUTE })],
      ['seconds', running(1000, { label: WIDE_LABEL, warnMs: 119_000 })],
    ];
    const view = await mount(slide({ countdown: states[0]![1] }), { hooksConfig: { lang } });
    for (const [name, countdown] of states) {
      await view.update(slide({ countdown }));
      await fontsLoaded(page);
      const line = await box(page, IDS.line);
      const state = await box(page, IDS.state);
      const words = await page.getByTestId(IDS.state).textContent();
      console.log(`${lang} ${name}: "${words}" ${Math.round(state.width)} px`);
      expect.soft(line.width, `${lang} ${name} line`).toBeLessThanOrEqual(310);
      expect
        .soft(state.x + state.width, `${lang} ${name}: the state is inside the line`)
        .toBeLessThanOrEqual(line.x + line.width + 0.5);
    }

    await view.update(slide({ countdown: held(upCountdown()) }));
    await fontsLoaded(page);
    // Every line of the words stays inside the red disc (radius 72: the circle's 43 and half its stroke, centred on the ring).
    const reach = await page.getByTestId(IDS.time).evaluate((element) => {
      const ringBox = element.getBoundingClientRect();
      const x = ringBox.left + ringBox.width / 2;
      const y = ringBox.top + ringBox.height / 2;
      const range = document.createRange();
      range.selectNodeContents(element.firstElementChild!);
      // Half the line box's spare height is not ink.
      return Math.max(
        ...[...range.getClientRects()].flatMap((r) =>
          [r.left, r.right].flatMap((px) =>
            [r.top + 7, r.bottom - 7].map((py) => Math.hypot(px - x, py - y)),
          ),
        ),
      );
    });
    console.log(
      `${lang} up: "${await page.getByTestId(IDS.time).textContent()}" reaches ${Math.round(reach)} px at ${await page.getByTestId(IDS.time).evaluate((b) => getComputedStyle(b.firstElementChild!).fontSize)}`,
    );
    expect(reach).toBeLessThanOrEqual(72);
  });
}

for (const [palette, dark] of [
  ['cobalt', false],
  ['cobalt', true],
  ['midnight', false],
  ['midnight', true],
] as const) {
  const where = `${palette}, ${dark ? 'dark' : 'light'}`;
  for (const [phase, countdown] of [
    ['running', running(18 * MINUTE + 42_000, { limitMs: 25 * MINUTE })],
    ['paused', paused(12 * MINUTE + 8000, { limitMs: 25 * MINUTE })],
    ['last', running(47_000, { limitMs: 25 * MINUTE })],
    ['up', held(upCountdown())],
  ] as const) {
    test(`screenshot: the ring ${phase}, ${where}`, async ({ mount, page }) => {
      await mount(slide({ countdown, palette, dark }));
      await fontsLoaded(page);
      await expect(ring(page)).toHaveAttribute('data-phase', phase);
      await expect(page).toHaveScreenshot(
        `ring-${phase}-${palette}-${dark ? 'dark' : 'light'}.png`,
      );
    });
  }
}
