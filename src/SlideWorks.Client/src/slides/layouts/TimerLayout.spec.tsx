import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { lookStyle } from '../../look/lookStyle';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { SlideFrame } from '../SlideFrame';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';
import type { TimerSlots } from '../slots/timer';
import { TimerLayout } from './TimerLayout';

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

// The layout with a timer, which the renderer doesn't pass it, in the frame and the look a slide gives it. A plain
// function: CT only mounts components from source.
function render(timerMs: number | null, drawn: TimerSlots = slots, palette = 'cobalt') {
  const look = lookViewOf('talk', palette);
  return (
    <div style={{ ...lookStyle(look), width: 1920, height: 1080 }}>
      <SlideFrame
        layout="timer"
        surface="dark"
        part={null}
        parts={[]}
        number={3}
        total={8}
        deckTitle={deck.title}
        author={deck.author}
        look={look}
        deepDive={false}
        titleStamp={null}
      >
        <TimerLayout
          slots={drawn}
          step={0}
          deck={{ ...deck, look }}
          timer={timerMs === null ? undefined : { limitMs: timerMs }}
        />
      </SlideFrame>
    </div>
  );
}

// The whole slide, as the deck draws it, with the palette's night surface.
function slide(palette: string, drawn: TimerSlots) {
  return (
    <SlideRenderer
      slide={{ number: 3, layout: 'timer', part: null, deepDive: false, slots: drawn }}
      deck={{ ...deck, look: lookViewOf('talk', palette) }}
      total={8}
      step={0}
    />
  );
}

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
  await mount(render(25 * MINUTE));
  await fontsLoaded(page);
  await expect(page.getByTestId('timer-headline')).toHaveText('Group work');
  await expect(page.getByTestId('timer-time')).toHaveText('25:00');
  await expect(page.getByTestId('timer-line')).toHaveText(slots.instruction!);
  await expect(page.getByText(slots.done!)).toHaveCount(0);
  expect((await size(page, 'timer-headline')).font).toBe('60px');
  expect((await size(page, 'timer-time')).font).toBe('420px');
  expect((await size(page, 'timer-line')).font).toBe('38px');
  const bar = await size(page, 'timer-bar');
  expect([bar.width, bar.height]).toEqual([1180, 18]);
  const left = await page.getByTestId('timer-bar').locator('i').boundingBox();
  expect(left?.width).toBe(1180);
});

test('without a timer it draws the headline and the instruction only', async ({ mount, page }) => {
  await mount(render(null));
  await expect(page.getByTestId('timer-headline')).toHaveText('Group work');
  await expect(page.getByTestId('timer-line')).toHaveText(slots.instruction!);
  await expect(page.getByTestId('timer-time')).toHaveCount(0);
  await expect(page.getByTestId('timer-bar')).toHaveCount(0);
});

test('without an instruction it draws no line, and done waits for zero', async ({
  mount,
  page,
}) => {
  await mount(render(5 * MINUTE, { headline: 'Break', done: 'Back to your seats.' }));
  await expect(page.getByTestId('timer-time')).toHaveText('5:00');
  await expect(page.getByTestId('timer-line')).toHaveCount(0);
});

test('from one hour the digits are smaller and stay inside 1680 px', async ({ mount, page }) => {
  await mount(render(85 * MINUTE));
  await fontsLoaded(page);
  await expect(page.getByTestId('timer-time')).toHaveText('1:25:00');
  const time = await size(page, 'timer-time');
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
    await mount(render(25 * MINUTE, { headline }));
    await fontsLoaded(page);
    const box = await size(page, 'timer-headline');
    expect(box.height).toBeLessThan(2 * 60);
    expect(box.overflows).toBe(false);
  });
}

test('on a slide it is dark, with no footer or tracker', async ({ mount, page }) => {
  await mount(slide('cobalt', slots));
  await expect(page.getByTestId('slide-frame')).toHaveAttribute('data-surface', 'dark');
  await expect(page.getByTestId('slide-frame')).toHaveAttribute('data-dark', 'true');
  await expect(page.getByText('Guardrails workshop')).toHaveCount(0);
});

for (const palette of ['cobalt', 'midnight']) {
  test(`screenshot: the timer slide in ${palette}`, async ({ mount, page }) => {
    await mount(<div style={{ width: 1920, height: 1080 }}>{slide(palette, slots)}</div>);
    await expect(page).toHaveScreenshot(`timer-${palette}.png`);
  });

  test(`screenshot: the clock standing still in ${palette}`, async ({ mount, page }) => {
    await mount(render(25 * MINUTE, slots, palette));
    await expect(page).toHaveScreenshot(`timer-clock-${palette}.png`);
  });
}

test('screenshot: a long instruction', async ({ mount, page }) => {
  await mount(slide('cobalt', { headline: 'Group work', instruction: LONG_LINE }));
  await fontsLoaded(page);
  expect((await size(page, 'timer-line')).height).toBeLessThan(2 * 38 * 1.4);
  await expect(page).toHaveScreenshot('timer-long-line.png');
});
