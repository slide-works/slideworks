import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { LookView } from '../../api/types';
import { CountdownSourceProvider } from '../../countdown/CountdownSource';
import type { Countdown, SlideTimer } from '../../countdown/types';
import {
  guestRunningWith,
  guestSlideTimer,
  pausedWith,
  readyWith,
  runningWith,
  slideTimer,
  upCountdown,
} from '../../test-support/fixtures/countdown';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { deckPlay } from '../../test-support/fixtures/screens';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { JoinProvider } from '../JoinContext';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';
import type { TimerSlots } from '../slots/timer';
import { TIMER_SLIDE_TEST_IDS as IDS } from './timerTestIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const MINUTE = 60_000;

const deck: SlideDeck = {
  title: 'Guardrails workshop',
  author: 'Sam Rivera',
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

const slots: TimerSlots = {
  headline: 'Group work',
  instruction: 'Pairs. One keyboard. Score your partner’s guardrail.',
  done: 'Stop typing and swap seats.',
};

// The slot's 78 characters of prose.
const LONG_LINE = 'Pairs share one keyboard and score the other team’s guardrail before the break';

const held = (countdown: Countdown): Countdown => ({
  ...countdown,
  // It "arrives" later than any performance.now(), so none of its time has passed.
  clock: countdown.clock && { ...countdown.clock, receivedAt: Number.MAX_SAFE_INTEGER },
});

// A countdown of the sample slide, standing at this much left.
const running = (leftMs: number, over: Partial<Countdown> = {}) =>
  held(runningWith(leftMs, { limitMs: 25 * MINUTE, ...over }));
const paused = (leftMs: number, over: Partial<Countdown> = {}) =>
  pausedWith(leftMs, { limitMs: 25 * MINUTE, ...over });

const timerOf = (limitMs: number): SlideTimer => ({ ...slideTimer(), limitMs });

type Drawn = {
  slots?: TimerSlots;
  // null is a slide saved without a timer row.
  timer?: SlideTimer | null;
  // The presentation's countdown; left out, nothing live is under the slide.
  countdown?: Countdown | null;
  look?: LookView;
};

// The whole slide, as the deck draws it. A plain function: CT only mounts components from source.
function slide({
  slots: drawn = slots,
  timer = timerOf(25 * MINUTE),
  countdown,
  look = lookViewOf('talk', 'cobalt'),
}: Drawn = {}) {
  return (
    <div style={{ width: 1920, height: 1080 }}>
      <CountdownSourceProvider
        source={countdown === undefined ? undefined : { countdown, settled: true }}
      >
        <SlideRenderer
          slide={{
            number: 3,
            layout: 'timer',
            part: null,
            deepDive: false,
            timer: timer ?? undefined,
            slots: drawn,
          }}
          deck={{ ...deck, look }}
          total={8}
          step={0}
        />
      </CountdownSourceProvider>
    </div>
  );
}

const root = (page: Page) => page.getByTestId(IDS.root);
const time = (page: Page) => page.getByTestId(IDS.time);
const line = (page: Page) => page.getByTestId(IDS.line);
const clock = (page: Page) => page.getByTestId(IDS.clock);
const barShare = (page: Page) =>
  page
    .getByTestId(IDS.bar)
    .locator('i')
    .evaluate((i) => Math.round((i.clientWidth / i.parentElement!.clientWidth) * 100));
// What a token or a colour comes to on the slide.
const colour = (page: Page, value: string) =>
  page.getByTestId('slide-frame').evaluate((frame, wanted) => {
    const probe = frame.appendChild(document.createElement('i'));
    probe.style.color = wanted;
    const drawn = getComputedStyle(probe).color;
    probe.remove();
    return drawn;
  }, value);
const style = (page: Page, testId: string, property: string) =>
  page
    .getByTestId(testId)
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
const background = (page: Page) => style(page, 'slide-frame', 'background-color');
const pulse = (page: Page) =>
  page.getByTestId('slide-frame').evaluate((frame) => getComputedStyle(frame).animationName);

// Where an element's own letters are drawn, from top to bottom: its line box has more room than they fill.
const ink = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((element) => {
    const text = element.textContent ?? '';
    // An empty inline block stands on the baseline.
    const mark = element.appendChild(document.createElement('span'));
    mark.style.display = 'inline-block';
    const baseline = mark.getBoundingClientRect().bottom;
    mark.remove();
    const css = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const drawn = context.measureText(text);
    return {
      top: baseline - drawn.actualBoundingBoxAscent,
      bottom: baseline + drawn.actualBoundingBoxDescent,
    };
  });
const size = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((element) => ({
    font: getComputedStyle(element).fontSize,
    width: element.getBoundingClientRect().width,
    overflows: element.scrollWidth > element.clientWidth,
    height: element.getBoundingClientRect().height,
  }));

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('with a timer it draws the headline, the full time, the bar and the instruction', async ({
  mount,
  page,
}) => {
  await mount(slide());
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.headline)).toHaveText('Group work');
  await expect(page.getByTestId(IDS.time)).toHaveText('25:00');
  await expect(page.getByTestId(IDS.line)).toHaveText(slots.instruction!);
  await expect(page.getByText(slots.done!)).toHaveCount(0);
  expect((await size(page, IDS.headline)).font).toBe('60px');
  expect((await size(page, IDS.time)).font).toBe('420px');
  expect((await size(page, IDS.line)).font).toBe('38px');
  const bar = await size(page, IDS.bar);
  expect([bar.width, bar.height]).toEqual([1180, 18]);
  const left = await page.getByTestId(IDS.bar).locator('i').boundingBox();
  expect(left?.width).toBe(1180);
});

test('without a timer it draws the headline and the instruction only', async ({ mount, page }) => {
  await mount(slide({ timer: null }));
  await expect(page.getByTestId(IDS.headline)).toHaveText('Group work');
  await expect(page.getByTestId(IDS.line)).toHaveText(slots.instruction!);
  await expect(page.getByTestId(IDS.time)).toHaveCount(0);
  await expect(page.getByTestId(IDS.bar)).toHaveCount(0);
});

test('without an instruction it draws no line, and done waits for zero', async ({
  mount,
  page,
}) => {
  await mount(
    slide({
      timer: timerOf(5 * MINUTE),
      slots: { headline: 'Break', done: 'Back to your seats.' },
    }),
  );
  await expect(page.getByTestId(IDS.time)).toHaveText('5:00');
  await expect(page.getByTestId(IDS.line)).toHaveCount(0);
});

test('from one hour the digits are smaller and stay inside 1680 px', async ({ mount, page }) => {
  await mount(slide({ timer: timerOf(85 * MINUTE) }));
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.time)).toHaveText('1:25:00');
  const time = await size(page, IDS.time);
  expect(time.font).toBe('300px');
  expect(time.width).toBeLessThanOrEqual(1680);
  expect(time.overflows).toBe(false);
});

// The widest headlines the server takes, each on one row.
for (const headline of [
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'Gruppenarbeit für alle!!',
  'กลุ่มทำงานร่วมกันเขียนกฎ',
]) {
  test(`a 24-character headline stays on one row: ${headline}`, async ({ mount, page }) => {
    await mount(slide({ slots: { ...slots, headline } }));
    await fontsLoaded(page);
    const box = await size(page, IDS.headline);
    expect(box.height).toBeLessThan(2 * 60);
    expect(box.overflows).toBe(false);
  });
}

test('on a slide it is dark, with no footer or tracker', async ({ mount, page }) => {
  await mount(slide());
  await expect(page.getByTestId('slide-frame')).toHaveAttribute('data-surface', 'dark');
  await expect(page.getByTestId('slide-frame')).toHaveAttribute('data-dark', 'true');
  await expect(page.getByText('Guardrails workshop')).toHaveCount(0);
});

for (const palette of ['cobalt', 'midnight']) {
  test(`screenshot: the timer slide in ${palette}`, async ({ mount, page }) => {
    await mount(slide({ timer: null, look: lookViewOf('talk', palette) }));
    await fontsLoaded(page);
    await expect(page).toHaveScreenshot(`timer-${palette}.png`);
  });

  test(`screenshot: the clock standing still in ${palette}`, async ({ mount, page }) => {
    await mount(slide({ look: lookViewOf('talk', palette) }));
    await fontsLoaded(page);
    await expect(page).toHaveScreenshot(`timer-clock-${palette}.png`);
  });
}

test('screenshot: a long instruction', async ({ mount, page }) => {
  await mount(slide({ timer: null, slots: { headline: 'Group work', instruction: LONG_LINE } }));
  await fontsLoaded(page);
  expect((await size(page, IDS.line)).height).toBeLessThan(2 * 38 * 1.4);
  await expect(page).toHaveScreenshot('timer-long-line.png');
});

test('a running countdown counts in the digits and empties the bar', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: running(20 * MINUTE) }));

  await expect(root(page)).toHaveAttribute('data-phase', 'running');
  await expect(time(page)).toHaveText('20:00');
  await fontsLoaded(page);
  expect(await barShare(page)).toBe(80);
  await expect(line(page)).toHaveText(slots.instruction!);
  await expect(page.getByTestId(IDS.paused)).toHaveCount(0);

  await view.update(slide({ countdown: running(5 * MINUTE) }));
  await expect(time(page)).toHaveText('5:00');
  expect(await barShare(page)).toBe(20);
});

test('a ready countdown shows the full time', async ({ mount, page }) => {
  await mount(slide({ countdown: readyWith(25 * MINUTE) }));

  await expect(root(page)).toHaveAttribute('data-phase', 'ready');
  await expect(time(page)).toHaveText('25:00');
  expect(await barShare(page)).toBe(100);
});

test('a paused countdown greys the digits and says so under them', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: running(12 * MINUTE) }));
  await fontsLoaded(page);
  const before = await time(page).boundingBox();

  await view.update(slide({ countdown: paused(12 * MINUTE) }));

  await expect(page.getByTestId(IDS.paused)).toHaveText('Paused');
  expect(await style(page, IDS.time, 'color')).toBe(await colour(page, 'var(--sw-night-2)'));
  expect(await time(page).boundingBox()).toEqual(before);
  await fontsLoaded(page);
  const word = (await page.getByTestId(IDS.paused).boundingBox())!;
  const bar = (await page.getByTestId(IDS.bar).boundingBox())!;
  expect(word.y + word.height).toBeLessThanOrEqual(bar.y);
  expect((await ink(page, IDS.paused)).top).toBeGreaterThan((await ink(page, IDS.time)).bottom);
});

// Thai has a tone mark above its letters, and digits from one hour leave less room under them.
for (const [lang, word] of [
  ['en', 'Paused'],
  ['th', 'หยุดชั่วคราว'],
] as const) {
  for (const limitMs of [25 * MINUTE, 85 * MINUTE]) {
    test(`the paused word clears the digits and the bar: ${lang}, ${limitMs / MINUTE} min`, async ({
      mount,
      page,
    }) => {
      const timer = timerOf(limitMs);
      await mount(slide({ timer, countdown: paused(limitMs, { limitMs }) }), {
        hooksConfig: { lang },
      });
      await expect(page.getByTestId(IDS.paused)).toHaveText(word);
      await fontsLoaded(page);

      const digits = await ink(page, IDS.time);
      const drawn = await ink(page, IDS.paused);
      expect(drawn.top - digits.bottom).toBeGreaterThanOrEqual(3);
      expect(drawn.bottom).toBeLessThan((await page.getByTestId(IDS.bar).boundingBox())!.y);
    });
  }
}

test('the template’s accent bar is hidden in every phase', async ({ mount, page }) => {
  const view = await mount(slide());
  const accent = page.getByTestId('top-bar');
  await expect(root(page)).toBeVisible();
  await expect(accent).toHaveCount(1);
  await expect(accent).toBeHidden();

  for (const [phase, countdown] of [
    ['ready', readyWith(25 * MINUTE)],
    ['running', running(20 * MINUTE)],
    ['paused', paused(20 * MINUTE)],
    ['last', running(47_000)],
    ['up', held(upCountdown())],
  ] as const) {
    await view.update(slide({ countdown }));
    await expect(root(page)).toHaveAttribute('data-phase', phase);
    await expect(accent).toBeHidden();
  }
  await view.update(slide({ countdown: null }));
  await expect(clock(page)).toHaveCount(0);
  await expect(accent).toBeHidden();
  await view.update(slide({ timer: null }));
  await expect(accent).toBeHidden();
});

test('in the last minute the digits and the bar are orange', async ({ mount, page }) => {
  await mount(slide({ countdown: running(47_000) }));

  await expect(root(page)).toHaveAttribute('data-phase', 'last');
  const orange = await colour(page, 'var(--sw-warn)');
  expect(await style(page, IDS.time, 'color')).toBe(orange);
  expect(
    await page
      .getByTestId(IDS.bar)
      .locator('i')
      .evaluate((i) => getComputedStyle(i).backgroundColor),
  ).toBe(orange);
});

test('at zero the whole slide is red, with Time’s up, no bar and the done line', async ({
  mount,
  page,
}) => {
  const view = await mount(slide({ countdown: running(1000) }));
  const night = await background(page);
  await expect(page.getByText(slots.done!)).toHaveCount(0);

  await view.update(slide({ countdown: running(0) }));
  await fontsLoaded(page);

  const red = await colour(page, 'var(--sw-time-up)');
  expect(night).not.toBe(red);
  expect(await style(page, 'slide-frame', 'animation-iteration-count')).toBe('3');
  await view.update(slide({ countdown: held(upCountdown()) }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await background(page)).toBe(red);
  const frame = (await page.getByTestId('slide-frame').boundingBox())!;
  expect([frame.width, frame.height]).toEqual([1920, 1080]);
  await expect(time(page)).toHaveText('Time’s up');
  expect(await style(page, IDS.time, 'font-size')).toBe('260px');
  await expect(page.getByTestId(IDS.bar)).toHaveCount(0);
  await expect(line(page)).toHaveText(slots.done!);
  const white = await colour(page, 'var(--sw-on-time-up)');
  for (const id of [IDS.headline, IDS.time, IDS.line]) {
    expect(await style(page, id, 'color'), id).toBe(white);
  }
});

test('at zero without a done line the instruction stays', async ({ mount, page }) => {
  await mount(
    slide({
      countdown: held(upCountdown()),
      slots: { headline: 'Group work', instruction: slots.instruction },
    }),
  );

  await expect(line(page)).toHaveText(slots.instruction!);
});

test('pulses three times when it sees zero happen, not on a slide drawn at zero', async ({
  mount,
  page,
}) => {
  const view = await mount(slide({ countdown: held(upCountdown()) }));
  await expect(time(page)).toHaveText('Time’s up');
  expect(await pulse(page)).toBe('none');

  await view.update(slide({ countdown: running(1000) }));
  await view.update(slide({ countdown: running(0) }));

  expect(await pulse(page)).not.toBe('none');
  expect(await style(page, 'slide-frame', 'animation-iteration-count')).toBe('3');
});

test('does not pulse under reduced motion', async ({ mount, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const view = await mount(slide({ countdown: running(1000) }));

  await view.update(slide({ countdown: running(0) }));

  await expect(time(page)).toHaveText('Time’s up');
  expect(await pulse(page)).toBe('none');
});

test('after Clear it draws the headline and the instruction, no clock', async ({ mount, page }) => {
  const view = await mount(slide({ countdown: held(upCountdown()) }));

  await view.update(slide({ countdown: null }));

  await expect(clock(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.headline)).toHaveText(slots.headline);
  await expect(line(page)).toHaveText(slots.instruction!);
  await expect(root(page)).not.toHaveAttribute('data-phase');
  expect(await background(page)).not.toBe(await colour(page, 'var(--sw-time-up)'));
});

test('another slide’s countdown leaves the full time standing', async ({ mount, page }) => {
  await mount(slide({ countdown: running(47_000, { key: 'another' }) }));

  await expect(root(page)).toHaveAttribute('data-phase', 'still');
  await expect(time(page)).toHaveText('25:00');
});

test('a slide saved without a timer draws no clock while a countdown runs', async ({
  mount,
  page,
}) => {
  await mount(slide({ timer: null, countdown: held(upCountdown()) }));

  await expect(page.getByTestId(IDS.headline)).toHaveText(slots.headline);
  await expect(clock(page)).toHaveCount(0);
  await expect(line(page)).toHaveText(slots.instruction!);
});

test('a guest’s slide, whose timer has no key, goes by here', async ({ mount, page }) => {
  const own = { ...guestRunningWith(47_000, true) };
  const view = await mount(slide({ timer: guestSlideTimer(), countdown: held(own) }));
  await expect(root(page)).toHaveAttribute('data-phase', 'last');
  await expect(time(page)).toHaveText('0:47');

  await view.update(
    slide({ timer: guestSlideTimer(), countdown: held(guestRunningWith(47_000, false)) }),
  );

  await expect(root(page)).toHaveAttribute('data-phase', 'still');
});

test('the clock is one picture with one name, and nothing is read out as it counts', async ({
  mount,
  page,
}) => {
  const view = await mount(slide({ countdown: running(20 * MINUTE) }));
  await expect(clock(page)).toHaveRole('img');
  await expect(clock(page)).toHaveAccessibleName('Countdown, 20:00 left');
  await expect(page.locator('[aria-live], [role="status"], [role="timer"]')).toHaveCount(0);
  // The role hides what is inside it, the digits with it.
  expect(await page.getByTestId('slide-frame').ariaSnapshot()).not.toMatch(/: "?20:00/);

  await view.update(slide({ countdown: paused(20 * MINUTE) }));
  await expect(clock(page)).toHaveAccessibleName('Countdown, 20:00 left, Paused');
  await view.update(slide({ countdown: running(47_000) }));
  await expect(clock(page)).toHaveAccessibleName('Countdown, 0:47 left, last minute');
  await view.update(slide({ countdown: running(0) }));
  await expect(clock(page)).toHaveAccessibleName('Countdown, 0:00 left, Time’s up');
});

for (const [from, limitMs] of [
  ['1:25:00', 85 * MINUTE],
  ['1:00:00', 60 * MINUTE],
] as const) {
  test(`a timer of ${from} keeps one size down to 59:59`, async ({ mount, page }) => {
    const timer = timerOf(limitMs);
    const view = await mount(slide({ timer, countdown: running(limitMs, { limitMs }) }));
    await expect(time(page)).toHaveText(from);
    expect(await style(page, IDS.time, 'font-size')).toBe('300px');

    await view.update(slide({ timer, countdown: running(60 * MINUTE - 1000, { limitMs }) }));

    await expect(time(page)).toHaveText('59:59');
    expect(await style(page, IDS.time, 'font-size')).toBe('300px');
  });
}

test('forced colours keep the bar and the words in every phase', async ({ mount, page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  const view = await mount(slide({ countdown: running(20 * MINUTE) }));
  const canvasText = await colour(page, 'CanvasText');
  const fill = () =>
    page
      .getByTestId(IDS.bar)
      .locator('i')
      .evaluate((i) => getComputedStyle(i).backgroundColor);

  for (const countdown of [running(20 * MINUTE), paused(20 * MINUTE), running(47_000)]) {
    await view.update(slide({ countdown }));
    expect(await fill()).toBe(canvasText);
    expect(await style(page, IDS.time, 'color')).toBe(canvasText);
  }
  await view.update(slide({ countdown: running(0) }));
  await expect(time(page)).toHaveText('Time’s up');
  expect(await style(page, IDS.time, 'color')).toBe(canvasText);
});

test('at zero the join bar stands on night, readable on the red, clear of the words', async ({
  mount,
  page,
}) => {
  const look = { ...lookViewOf('talk', 'cobalt'), joinBar: true };
  await mount(
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner={false}>
      {slide({ look, countdown: held(upCountdown()), slots: { ...slots, done: LONG_LINE } })}
    </JoinProvider>,
  );
  await fontsLoaded(page);

  const night = await colour(page, 'var(--sw-night)');
  expect(await style(page, 'join-bar', 'background-color')).toBe(night);
  const bar = (await page.getByTestId('join-bar').boundingBox())!;
  const words = (await line(page).boundingBox())!;
  expect(words.y + words.height).toBeLessThan(bar.y);
});

// The languages of the catalogue: Time’s up stays on one line inside the words' 1680 px.
for (const [lang, words] of [
  ['en', 'Time’s up'],
  ['de', undefined],
  ['es', undefined],
  ['fr', undefined],
  ['id', undefined],
  ['it', undefined],
  ['ja', undefined],
  ['ko', undefined],
  ['ms', undefined],
  ['nl', undefined],
  ['pt', undefined],
  ['th', undefined],
  ['vi', undefined],
  ['zh-Hans', undefined],
  ['zh-Hant', undefined],
] as const) {
  test(`Time’s up stays on one line: ${lang}`, async ({ mount, page }) => {
    await mount(slide({ countdown: held(upCountdown()) }), { hooksConfig: { lang } });
    await expect(time(page)).toBeVisible();
    await fontsLoaded(page);
    // The translation has arrived: German and Thai must not be measured in English.
    if (words === undefined) await expect(time(page)).not.toHaveText('Time’s up');
    await fontsLoaded(page);

    await expect.poll(async () => (await size(page, IDS.time)).width).toBeLessThanOrEqual(1680);
    const drawn = await size(page, IDS.time);
    const font = Number.parseFloat(drawn.font);
    expect(drawn.height).toBeLessThan(2 * 1.1 * font);
  });
}

// A 1x1 PNG; the logo needs to load.
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('shows the template’s corner logo, clear of the words', async ({ mount, page }) => {
  await page.route('**/api/templates/tpl_t/assets/dark', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PIXEL, 'base64') }),
  );
  const look = lookViewOf('talk', 'cobalt', {
    logos: { light: null, dark: '/api/templates/tpl_t/assets/dark', showOnDark: true },
  });
  const full = {
    headline: 'WWWWWWWWWWWWWWWWWWWWWWWW',
    instruction: LONG_LINE,
    done: LONG_LINE,
  };
  const timer = timerOf(85 * MINUTE);
  const view = await mount(slide({ look, slots: full, timer }));
  const logo = page.getByTestId('corner-logo');
  await expect(logo).toBeVisible();

  for (const countdown of [running(85 * MINUTE, { limitMs: 85 * MINUTE }), held(upCountdown())]) {
    await view.update(slide({ look, slots: full, timer, countdown }));
    await fontsLoaded(page);
    const mark = (await logo.boundingBox())!;
    for (const id of [IDS.headline, IDS.time, IDS.line]) {
      const words = (await page.getByTestId(id).boundingBox())!;
      expect(words.y + words.height, id).toBeLessThan(mark.y);
    }
  }
});

for (const palette of ['cobalt', 'midnight']) {
  for (const [phase, countdown] of [
    ['running', running(18 * MINUTE + 42_000)],
    ['paused', paused(12 * MINUTE + 8000)],
    ['last', running(47_000)],
    ['up', held(upCountdown())],
  ] as const) {
    test(`screenshot: the timer slide ${phase} in ${palette}`, async ({ mount, page }) => {
      await mount(slide({ countdown, look: lookViewOf('talk', palette) }));
      await fontsLoaded(page);
      await expect(root(page)).toHaveAttribute('data-phase', phase);
      await expect(page).toHaveScreenshot(`timer-${phase}-${palette}.png`);
    });
  }
}

test('screenshot: the timer slide paused in Thai at 1:25:00', async ({ mount, page }) => {
  const limitMs = 85 * MINUTE;
  await mount(slide({ timer: timerOf(limitMs), countdown: paused(limitMs, { limitMs }) }), {
    hooksConfig: { lang: 'th' },
  });
  await expect(page.getByTestId(IDS.paused)).toHaveText('หยุดชั่วคราว');
  await fontsLoaded(page);
  await expect(page).toHaveScreenshot('timer-paused-hour-thai.png');
});
