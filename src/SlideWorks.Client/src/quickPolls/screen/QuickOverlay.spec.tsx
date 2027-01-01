import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import type { CaptionFeed } from '../../captions/captionFeed';
import { CountdownSourceProvider } from '../../countdown/CountdownSource';
import { SLIDE_COUNTDOWN_TEST_IDS as RING } from '../../countdown/slides/testIds';
import { CaptionsLayer } from '../../player/captions/CaptionsLayer';
import { ScreenCaptionsFixture } from '../../player/captions/ScreenCaptionsFixture';
import type { PollControlView } from '../../polls/types';
import type { OpenResponseControlView } from '../../openResponses/types';
import { JoinProvider } from '../../slides/JoinContext';
import { quickOpenControl } from '../../test-support/fixtures/quickOpenStates';
import { QuickWordsFixture } from '../../test-support/QuickWordsFixture';
import { openEntries } from '../../test-support/stubQuickOpen';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { SlideDeck } from '../../slides/slots';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { runningWith, slideTimer } from '../../test-support/fixtures/countdown';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import {
  quickPollControl,
  quickPollControlState,
  type QuickPollPhaseSample,
} from '../../test-support/fixtures/quickPollStates';
import { deckPlay } from '../../test-support/fixtures/screens';
import { fontsLoaded } from '../../test-support/phone';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import type { QuickPreset } from '../types';
import {
  QUICK_SCREEN_TEST_IDS as IDS,
  quickScreenBarTestId,
  quickScreenPercentTestId,
  quickScreenRowTestId,
} from './testIds';

// The quick poll over a slide (SW-619 C6), through the fixture provider, as the big screen draws it.

test.use({ viewport: { width: 1920, height: 1080 } });

// The samples' slide.
const SLIDE = 8;
const PRESETS: QuickPreset[] = ['yesNo', 'yesNoNotSure', 'agree', 'rating', 'abcd', 'number'];
const PHASES: QuickPollPhaseSample[] = ['open', 'hidden', 'closed'];

type Scene = {
  control: PollControlView | null;
  // A quick word cloud or short text, in the control's place.
  words?: OpenResponseControlView;
  template?: string;
  palette?: string;
  dark?: boolean;
  timer?: boolean;
  // A slide with a timer whose countdown was cleared: it keeps the ring's room but draws none.
  cleared?: boolean;
  joinBar?: boolean;
  captions?: boolean;
  // Without one, the slide is drawn as the deck page, print and previews draw it: with no live screen.
  live?: boolean;
  step?: number;
};

const LINES: CaptionFeed = {
  state: captionsState('pausedLeftApp', { state: 'live', pausedBy: null, speakerName: 'Sam' }),
  lines: [
    captionLine('finalTranslated', {
      seq: 1,
      lang: 'en',
      from: 'en',
      text: 'So before I show you how we did it, a quick question for everyone in the room.',
    }),
  ],
  partial: null,
};

// A plain function: CT only mounts components from source.
function scene({
  control,
  words,
  template = 'talk',
  palette = 'cobalt',
  dark = false,
  timer = false,
  cleared = false,
  joinBar = false,
  captions = false,
  live = true,
  step = 9,
}: Scene) {
  const deck: SlideDeck = {
    title: 'Ship smaller',
    author: 'Sam Rivera',
    parts: [],
    look: { ...lookViewOf(template, palette), joinBar, captions },
    deepDives: [],
  };
  const countdown = runningWith(47_000, { label: 'Pair work' });
  const slide = (
    <SlideRenderer
      slide={
        {
          number: SLIDE,
          layout: 'bullets',
          part: null,
          deepDive: false,
          surface: dark ? 'dark' : null,
          timer: timer ? slideTimer() : undefined,
          slots: LAYOUT_SLOTS.bullets,
        } as RenderableSlide
      }
      deck={deck}
      total={16}
      step={step}
    />
  );
  return (
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: joinBar }} owner={false}>
      <CountdownSourceProvider
        source={
          timer
            ? {
                countdown: cleared
                  ? null
                  : {
                      ...countdown,
                      clock: { ...countdown.clock!, receivedAt: Number.MAX_SAFE_INTEGER },
                    },
                settled: true,
              }
            : undefined
        }
      >
        <ScreenCaptionsFixture feed={captions ? LINES : null}>
          <div style={{ position: 'relative', width: 1920, height: 1080 }}>
            {words ? (
              <QuickWordsFixture slide={SLIDE} view={words}>
                {slide}
              </QuickWordsFixture>
            ) : live ? (
              <PollScreenFixture control={control}>{slide}</PollScreenFixture>
            ) : (
              slide
            )}
            <CaptionsLayer enabled={captions} />
          </div>
        </ScreenCaptionsFixture>
      </CountdownSourceProvider>
    </JoinProvider>
  );
}

const overlay = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.overlay);
const card = (page: Page) => page.getByTestId(IDS.card);
const percents = async (page: Page, rows: number) => {
  const all = page.locator('[data-testid^="quick-screen-percent-"]');
  await expect(all).toHaveCount(rows);
  return all.allTextContents();
};
const boxOf = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;
type Box = Awaited<ReturnType<typeof boxOf>>;
const apart = (a: Box, b: Box) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

// Nothing of the card is cut off or has to be scrolled to.
async function expectAllFits(page: Page) {
  await fontsLoaded(page);
  await expect
    .poll(() =>
      card(page).evaluate((root) => {
        const box = root.getBoundingClientRect();
        const outside = [...root.querySelectorAll('*')].filter((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 &&
            (rect.top < box.top ||
              rect.bottom > box.bottom ||
              rect.left < box.left ||
              rect.right > box.right)
          );
        });
        const results = root.querySelector('[data-results]')!;
        const drawn = [...results.querySelectorAll('*')]
          .map((element) => element.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.height > 0);
        const question = root.querySelector('h2') ?? root.querySelector('p')!;
        const foot = root.querySelector('[data-phase]')!.parentElement!;
        return {
          outside: outside.length,
          scrolls: results.scrollHeight > results.clientHeight,
          overQuestion:
            Math.min(...drawn.map((rect) => rect.top)) < question.getBoundingClientRect().bottom,
          overFoot:
            Math.max(...drawn.map((rect) => rect.bottom)) > foot.getBoundingClientRect().top,
        };
      }),
    )
    .toEqual({ outside: 0, scrolls: false, overQuestion: false, overFoot: false });
}

const KIND: Partial<Record<QuickPreset, string>> = {
  yesNo: 'Pick one',
  yesNoNotSure: 'Pick one',
  agree: 'Pick one',
  rating: 'Rate it',
  abcd: 'Pick one',
  number: 'Your number',
};

for (const preset of PRESETS) {
  for (const phase of PHASES) {
    test(`${preset}, ${phase}`, async ({ mount, page }) => {
      const control = quickPollControl(preset, phase);
      await mount(scene({ control }));

      await expect(page.getByTestId(IDS.kind)).toHaveText(`Quick poll · ${KIND[preset]}`);
      if (control.question === '') await expect(page.getByTestId(IDS.question)).toHaveCount(0);
      else await expect(page.getByTestId(IDS.question)).toHaveText(control.question);
      await expect(page.getByTestId(IDS.state)).toHaveText(
        phase === 'closed' ? 'Closed · final result' : 'Open',
      );
      await expect(page.getByTestId(IDS.answered)).toHaveText(`${control.answered} answers`);
      await expect(page.getByTestId(IDS.prompt)).toHaveCount(phase === 'closed' ? 0 : 1);

      const hidden = phase === 'hidden';
      const bars = page.locator('[data-testid^="quick-screen-bar-"]');
      if (preset === 'number') {
        await expect(page.getByTestId(IDS.middle)).toHaveCount(hidden ? 0 : 1);
        await expect(page.getByTestId(IDS.hiddenNote)).toHaveCount(hidden ? 1 : 0);
        await expect(page.getByTestId(IDS.bin)).toHaveCount(hidden ? 0 : 11);
        if (!hidden) {
          await expect(page.getByTestId(IDS.middle)).toHaveText('Middle answer: 38');
          await expect(page.getByTestId(IDS.axis).locator('span')).toHaveText(['0', '100']);
        }
      } else {
        const rows = preset === 'rating' ? 5 : control.options.length;
        await expect(page.locator('[data-testid^="quick-screen-row-"]')).toHaveCount(rows);
        await expect(bars).toHaveCount(hidden ? 0 : rows);
        if (hidden) expect(await percents(page, rows)).toEqual(Array(rows).fill(''));
        if (preset === 'rating') {
          await expect(page.getByTestId(IDS.average)).toHaveText(
            hidden ? '?hidden until it closes' : '3.7average of 5',
          );
        }
        if (preset !== 'rating') {
          await expect(page.getByTestId(IDS.hiddenNote)).toHaveCount(hidden ? 1 : 0);
        }
      }
      await expectAllFits(page);
    });
  }

  // The room watches this screen: nothing in the DOM gives away a hidden result.
  test(`${preset}, hidden results are not in the DOM`, async ({ mount, page }) => {
    const control = quickPollControl(preset, 'hidden', { answered: 977 });
    const component = await mount(scene({ control }));
    await expect(card(page)).toBeVisible();
    const big = await overlay(page).innerHTML();
    expect(big).toContain('977');
    expect(big).not.toMatch(/\d%|width:|height:|Middle|average of|3\.7/);

    await component.update(
      scene({ control: { ...control, quick: { ...control.quick!, small: true } } }),
    );
    await expect(page.getByTestId(IDS.lead)).toHaveText('Results hidden');
    expect(await overlay(page).innerHTML()).not.toMatch(/\d%|width:|height:|Middle|3\.7/);
  });
}

test('the bars, the percentages and the rating follow the answers', async ({ mount, page }) => {
  const component = await mount(scene({ control: quickPollControl('yesNo') }));
  expect(await percents(page, 2)).toEqual(['68%', '32%']);

  await component.update(
    scene({ control: quickPollControl('yesNo', 'open', { answered: 40, counts: [10, 30] }) }),
  );
  expect(await percents(page, 2)).toEqual(['25%', '75%']);
  const ratio = async () =>
    (await boxOf(page, quickScreenBarTestId(1))).width /
    (await boxOf(page, quickScreenBarTestId(0))).width;
  await expect.poll(ratio).toBeCloseTo(3, 1);

  await component.update(scene({ control: quickPollControl('rating') }));
  await expect(page.getByTestId(quickScreenRowTestId(0))).toContainText('5 ★');
  await expect(page.getByTestId(quickScreenPercentTestId(0))).toHaveText('23%');
  await expect(page.getByTestId(quickScreenRowTestId(4))).toContainText('1 ★');
  await expect(page.getByTestId(quickScreenPercentTestId(4))).toHaveText('3%');
});

test('with reduced motion the bars jump', async ({ mount, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mount(scene({ control: quickPollControl('yesNo') }));
  const transition = () =>
    page
      .getByTestId(quickScreenBarTestId(0))
      .evaluate((bar) => getComputedStyle(bar).transitionDuration);
  expect(await transition()).toBe('0.6s');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await transition()).toBe('0s');
});

test('a screen reader gets the question and the state, not every count', async ({
  mount,
  page,
}) => {
  await mount(scene({ control: quickPollControl('yesNo', 'closed') }));
  const region = page.getByRole('region', { name: 'Quick poll' });
  await expect(region).toMatchAriaSnapshot(`
    - region "Quick poll":
      - paragraph: Quick poll · Pick one
      - heading "Who has tried this?"
      - paragraph: Closed · final result
  `);
  expect(await region.ariaSnapshot()).not.toMatch(/%|listitem/);
});

test('with no question the results take the room', async ({ mount, page }) => {
  const component = await mount(scene({ control: quickPollControl('yesNo') }));
  const withQuestion = await boxOf(page, quickScreenRowTestId(0));
  await component.update(scene({ control: quickPollControl('yesNo', 'open', { question: '' }) }));
  await expect(page.getByTestId(IDS.question)).toHaveCount(0);
  await expect
    .poll(async () => (await boxOf(page, quickScreenRowTestId(0))).y)
    .toBeLessThan(withQuestion.y);
});

for (const preset of ['yesNo', 'agree', 'abcd'] as const) {
  test(`${preset}: no answers, one answer and a tie for the lead`, async ({ mount, page }) => {
    const rows = quickPollControl(preset).options.length;
    const counts = (...some: number[]) => Array.from({ length: rows }, (_, i) => some[i] ?? 0);
    const view = (answered: number, given: number[], small = false) => {
      const control = quickPollControl(preset, 'open', { answered, counts: given });
      return { ...control, quick: { ...control.quick!, small } };
    };

    const component = await mount(scene({ control: view(0, counts()) }));
    await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
    expect(await percents(page, rows)).toEqual(Array(rows).fill('0%'));
    await component.update(scene({ control: view(0, counts(), true) }));
    await expect(page.getByTestId(IDS.lead)).toHaveText('No answers yet');

    await component.update(scene({ control: view(1, counts(1)) }));
    await expect(page.getByTestId(IDS.answered)).toHaveText('1 answer');
    expect((await percents(page, rows))[0]).toBe('100%');
    await component.update(scene({ control: view(1, counts(1), true) }));
    await expect(page.getByTestId(IDS.lead)).toHaveText(
      `${quickPollControl(preset).options[0]} 100%`,
    );

    await component.update(scene({ control: view(4, counts(2, 2)) }));
    expect((await percents(page, rows)).slice(0, 2)).toEqual(['50%', '50%']);
    await component.update(scene({ control: view(4, counts(2, 2), true) }));
    await expect(page.getByTestId(IDS.lead)).toHaveText('Tie at 50%');
  });
}

test('a rating and a number with no answers show a dash', async ({ mount, page }) => {
  const rating = quickPollControl('rating', 'open', {
    answered: 0,
    results: { type: 'scales', rows: [{ average: null, counts: [0, 0, 0, 0, 0] }] },
  });
  const component = await mount(scene({ control: rating }));
  await expect(page.getByTestId(IDS.average)).toHaveText('–average of 5');

  await component.update(scene({ control: numberControl(0, 100, [], null, 0) }));
  await expect(page.getByTestId(IDS.middle)).toHaveText('Middle answer: –');
  await expect(page.getByTestId(IDS.axis)).toBeVisible();
  await expect(page.getByTestId(IDS.bin)).toHaveCount(0);
});

function numberControl(
  lowest: number,
  highest: number,
  bins: { from: number; to: number; count: number }[],
  middle: number | null,
  answered = bins.reduce((sum, bin) => sum + bin.count, 0),
): PollControlView {
  return quickPollControl('number', 'open', {
    answered,
    ask: { type: 'guess', lowest, highest },
    results: { type: 'guess', bins, middle },
  });
}

test('a number where every answer is the same is one bar, as tall as the plot', async ({
  mount,
  page,
}) => {
  const bins = Array.from({ length: 20 }, (_, i) => ({
    from: i * 5,
    to: i === 19 ? 100 : i * 5 + 5,
    count: i === 8 ? 34 : 0,
  }));
  await mount(scene({ control: numberControl(0, 100, bins, 42) }));
  await expect(page.getByTestId(IDS.bin)).toHaveCount(1);
  await expect(page.getByTestId(IDS.middle)).toHaveText('Middle answer: 42');
  await expectAllFits(page);
});

test('a number from 0 to 1,000,000,000 fits', async ({ mount, page }) => {
  const bins = Array.from({ length: 20 }, (_, i) => ({
    from: i * 50_000_000,
    to: i === 19 ? 1_000_000_000 : (i + 1) * 50_000_000,
    count: i === 0 || i === 19 ? 3 : 0,
  }));
  await mount(scene({ control: numberControl(0, 1_000_000_000, bins, 999_999_999) }));
  await expect(page.getByTestId(IDS.bin)).toHaveCount(2);
  await expect(page.getByTestId(IDS.middle)).toHaveText('Middle answer: 999,999,999');
  await expect(page.getByTestId(IDS.axis).locator('span')).toHaveText(['0', '1,000,000,000']);
  await expectAllFits(page);
});

const LONG_QUESTION =
  'When your team last shipped something huge, what is the one thing that you would most like to have done differently now?';
const LONG_ANSWERS = [
  'Cut it into thinner slices that a customer could use sooner.',
  'Put it behind a flag and let one friendly team try it first.',
  'Agreed what done means before anyone had started to write it',
  'Asked the people who run it what would wake them up at night',
  'Written the awkward migration first and not left it to later',
];

const fullest = (overrides: Partial<PollControlView> = {}) =>
  quickPollControl('agree', 'open', {
    question: LONG_QUESTION,
    options: LONG_ANSWERS,
    ...overrides,
  });

for (const timer of [false, true]) {
  test(`a 120-character question and five 60-character answers fit${timer ? ' beside a countdown' : ''}`, async ({
    mount,
    page,
  }) => {
    expect(LONG_QUESTION).toHaveLength(120);
    expect(LONG_ANSWERS.map((answer) => answer.length)).toEqual([60, 60, 60, 60, 60]);
    await mount(scene({ control: fullest(), timer }));
    for (let i = 0; i < 5; i++)
      await expect(page.getByTestId(quickScreenRowTestId(i))).toContainText(LONG_ANSWERS[i]);
    await expectAllFits(page);
  });
}

const JA_QUESTION =
  'あなたのチームが最後に大きな機能をリリースしたとき、今ならどこを一番変えたいと思いますか。'
    .repeat(3)
    .slice(0, 120);
const JA_ANSWERS = [
  'お客様がもっと早く使えるように、もっと薄いスライスに分けてから順番に出していくべきでした。',
  'フラグの後ろに置いて、まず協力的なひとつのチームに試してもらってから全体に広げるべきでした。',
  '誰かがコードを書き始める前に、何をもって完了とするのかをきちんと全員で合意しておくべきでした。',
  '運用している人たちに、夜中に何が起きたら呼び出されるのかを先に聞いておくべきだったと思います。',
].map((answer) => answer.repeat(2).slice(0, 60));

for (const timer of [false, true]) {
  test(`a long Japanese question and typed answers fit${timer ? ' beside a countdown' : ''}`, async ({
    mount,
    page,
  }) => {
    expect(JA_QUESTION).toHaveLength(120);
    expect(JA_ANSWERS.map((answer) => answer.length)).toEqual([60, 60, 60, 60]);
    const control = quickPollControl('abcd', 'open', {
      question: JA_QUESTION,
      options: JA_ANSWERS,
    });
    await mount(
      scene({ control: { ...control, quick: { ...control.quick!, typed: true } }, timer }),
    );
    for (let i = 0; i < 4; i++)
      await expect(page.getByTestId(quickScreenRowTestId(i))).toContainText(JA_ANSWERS[i]);
    await expectAllFits(page);
  });
}

test('the question is fitted again when the countdown starts mid-poll', async ({ mount, page }) => {
  const component = await mount(scene({ control: fullest(), timer: true, cleared: true }));
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId(RING.ring)).toHaveCount(0);
  await expectAllFits(page);
  const wide = (await boxOf(page, IDS.card)).width;

  await component.update(scene({ control: fullest(), timer: true }));
  await expect(page.getByTestId(RING.ring)).toBeVisible();
  expect((await boxOf(page, IDS.card)).width).toBeLessThan(wide);
  await expectAllFits(page);
  await expect
    .poll(() =>
      page.getByTestId(IDS.question).evaluate((element) => {
        const size = parseFloat(getComputedStyle(element).fontSize);
        return Math.round((element as HTMLElement).offsetHeight / (size * 1.12));
      }),
    )
    .toBe(2);
});

test('a narrow last bin stays on the axis', async ({ mount, page }) => {
  const bins = Array.from({ length: 21 }, (_, i) => ({
    from: i * 50,
    to: i === 20 ? 1001 : (i + 1) * 50,
    count: i === 0 || i === 20 ? 3 : 0,
  }));
  await mount(scene({ control: numberControl(0, 1001, bins, 500) }));
  await expect(page.getByTestId(IDS.bin)).toHaveCount(2);
  const last = (await page.getByTestId(IDS.bin).last().boundingBox())!;
  const axis = await boxOf(page, IDS.axis);
  expect(last.x + last.width).toBeLessThanOrEqual(axis.x + axis.width);
});

test('a new round and a new poll start with their own bars, not the old ones draining', async ({
  mount,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const view = (overrides: Partial<PollControlView>) =>
    quickPollControl('yesNo', 'open', overrides);
  const moving = () =>
    page.getByTestId(quickScreenBarTestId(0)).evaluate((bar) => bar.getAnimations().length);
  const component = await mount(scene({ control: view({}) }));
  await expect(page.getByTestId(quickScreenBarTestId(0))).toBeVisible();

  await component.update(scene({ control: view({ answered: 40, counts: [10, 30] }) }));
  expect(await moving()).toBe(1);

  await component.update(scene({ control: view({ number: 2, answered: 0, counts: [0, 0] }) }));
  await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
  expect(await moving()).toBe(0);
  expect((await boxOf(page, quickScreenBarTestId(0))).width).toBe(0);

  await component.update(scene({ control: view({ question: 'And this one?' }) }));
  await expect(page.getByTestId(IDS.question)).toHaveText('And this one?');
  expect(await moving()).toBe(0);
});

for (const palette of ['cobalt', 'plum']) {
  test(`the quick poll line can be read on a dark ${palette} slide, big and small`, async ({
    mount,
    page,
  }) => {
    // Drawn to a canvas, so that any way a colour is computed reads as red, green and blue.
    const contrast = (surface: string) =>
      page.getByTestId(IDS.kind).evaluate((line, id) => {
        const context = document.createElement('canvas').getContext('2d')!;
        const light = (colour: string) => {
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
            const share = value / 255;
            return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const card = line.closest(`[data-testid="${id}"]`)!;
        const [low, high] = [
          light(getComputedStyle(line).color),
          light(getComputedStyle(card).backgroundColor),
        ].sort((a, b) => a - b);
        return (high + 0.05) / (low + 0.05);
      }, surface);

    const component = await mount(
      scene({ control: quickPollControl('yesNo'), palette, dark: true }),
    );
    expect(await contrast(IDS.card)).toBeGreaterThanOrEqual(4.5);
    await component.update(scene({ control: quickPollControlState('small'), palette, dark: true }));
    expect(await contrast(IDS.small)).toBeGreaterThanOrEqual(4.5);
  });
}

test('small and big again, with the counts kept', async ({ mount, page }) => {
  const component = await mount(scene({ control: quickPollControl('yesNo') }));
  const before = await percents(page, 2);

  await component.update(scene({ control: quickPollControlState('small') }));
  await expect(page.getByTestId(IDS.small)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.kind)).toHaveText('Quick poll · Open');
  await expect(page.getByTestId(IDS.lead)).toHaveText('Yes 68%');
  await expect(page.getByTestId(IDS.answered)).toHaveText('38 answers');

  await component.update(scene({ control: quickPollControl('yesNo') }));
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId(IDS.small)).toHaveCount(0);
  expect(await percents(page, 2)).toEqual(before);
});

test("the small card names a rating's average and a number's middle", async ({ mount, page }) => {
  const small = (preset: QuickPreset) => {
    const control = quickPollControl(preset);
    return { ...control, quick: { ...control.quick!, small: true } };
  };
  const component = await mount(scene({ control: small('rating') }));
  await expect(page.getByTestId(IDS.lead)).toHaveText('3.7 of 5');
  await component.update(scene({ control: small('number') }));
  await expect(page.getByTestId(IDS.lead)).toHaveText('Middle 38');
});

test('the small card cuts a long answer, never its share', async ({ mount, page }) => {
  const control = quickPollControlState('small');
  await mount(scene({ control: { ...control, options: [LONG_ANSWERS[1], 'No'] } }));
  await fontsLoaded(page);
  const share = page.getByTestId(IDS.lead).getByText('68%', { exact: true });
  await expect(share).toBeVisible();
  const card = await boxOf(page, IDS.small);
  const box = (await share.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(card.y + card.height);
  expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
});

test('the card stays clear of the join bar and the subtitles', async ({ mount, page }) => {
  const small = quickPollControlState('small');
  const component = await mount(
    scene({
      control: { ...small, options: [LONG_ANSWERS[0], 'No'] },
      joinBar: true,
      captions: true,
    }),
  );
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.lead)).toContainText('68%');
  const join = await boxOf(page, 'join-bar');
  const captions = await boxOf(page, CAPTIONS_TEST_IDS.screenBar);
  for (const other of [join, captions])
    expect(apart(await boxOf(page, IDS.small), other)).toBe(true);

  await component.update(scene({ control: fullest(), joinBar: true, captions: true }));
  await expect(card(page)).toBeVisible();
  for (const other of [join, captions])
    expect(apart(await boxOf(page, IDS.card), other)).toBe(true);
});

// Where the point is, is the ring or its line drawn on top?
const onTop = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return element.contains(hit);
  });

test('the countdown ring and its line stay uncovered', async ({ mount, page }) => {
  const component = await mount(scene({ control: quickPollControl('agree'), timer: true }));
  await fontsLoaded(page);
  for (const id of [RING.ring, RING.line]) {
    await expect(page.getByTestId(id)).toBeVisible();
    expect(apart(await boxOf(page, IDS.card), await boxOf(page, id))).toBe(true);
    expect(await onTop(page, id)).toBe(true);
  }

  await component.update(scene({ control: quickPollControlState('small'), timer: true }));
  await expect(page.getByTestId(IDS.small)).toBeVisible();
  expect(apart(await boxOf(page, IDS.small), await boxOf(page, RING.line))).toBe(true);
  expect(await onTop(page, RING.ring)).toBe(true);
});

test('no overlay without a live screen for this slide', async ({ mount, page }) => {
  const component = await mount(scene({ control: quickPollControl() }));
  await expect(overlay(page)).toHaveCount(1);

  // A thumbnail, print and preview_deck have no provider; the Next preview has one for another slide.
  await component.update(scene({ control: quickPollControl(), live: false }));
  await expect(page.getByTestId(`slide-${SLIDE}`)).toBeVisible();
  await expect(overlay(page)).toHaveCount(0);

  await component.update(
    scene({ control: quickPollControl('yesNo', 'open', { slide: SLIDE - 1 }) }),
  );
  await expect(page.getByTestId(`slide-${SLIDE}`)).toBeVisible();
  await expect(overlay(page)).toHaveCount(0);
});

test('a dismissed poll leaves the slide as it was, on the same step', async ({ mount, page }) => {
  const component = await mount(scene({ control: null, step: 1 }));
  const slide = page.getByTestId(`slide-${SLIDE}`);
  await fontsLoaded(page);
  const before = await slide.innerHTML();

  await component.update(scene({ control: quickPollControl(), step: 1 }));
  await expect(overlay(page)).toHaveCount(1);
  expect(await slide.innerHTML()).not.toBe(before);

  await component.update(scene({ control: quickPollControlState('dismissed'), step: 1 }));
  await expect(overlay(page)).toHaveCount(0);
  await expect.poll(() => slide.innerHTML()).toBe(before);
});

for (const template of ['talk', 'workshop', 'update']) {
  test(`the card takes its colours from the ${template} look, light and dark`, async ({
    mount,
    page,
  }) => {
    const colours = () =>
      card(page).evaluate((element) => {
        const style = getComputedStyle(element);
        return { ink: style.color, card: style.backgroundColor };
      });
    const component = await mount(scene({ control: quickPollControl(), template }));
    const light = await colours();
    expect(light.ink).not.toBe(light.card);

    await component.update(scene({ control: quickPollControl(), template, dark: true }));
    await expect.poll(colours).not.toEqual(light);
    const dark = await colours();
    expect(dark.ink).not.toBe(dark.card);
  });
}

const PICTURES: [string, Scene][] = [
  ['bars', { control: quickPollControl('agree'), joinBar: true }],
  ['rating', { control: quickPollControl('rating'), joinBar: true }],
  ['number', { control: quickPollControl('number', 'closed'), joinBar: true }],
  ['hidden', { control: quickPollControl('yesNoNotSure', 'hidden'), joinBar: true }],
  [
    'small card with join bar and subtitles',
    { control: quickPollControlState('small'), joinBar: true, captions: true },
  ],
  [
    'dark slide',
    { control: quickPollControl('abcd'), dark: true, palette: 'midnight', joinBar: true },
  ],
  [
    'fullest beside a countdown',
    { control: fullest(), timer: true, joinBar: true, captions: true },
  ],
];

for (const [name, drawn] of PICTURES) {
  test(`screenshot: quick poll ${name}`, async ({ mount, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const component = await mount(scene(drawn));
    await expect(overlay(page)).toHaveCount(1);
    await fontsLoaded(page);
    await expect(component).toHaveScreenshot(`quick-${name.replaceAll(' ', '-')}.png`);
  });
}

// SW-619 C11: a word cloud and short text, with the slides' own cloud and wall.
const THAI =
  'เราควรแบ่งงานให้เล็กลงและส่งมอบให้ลูกค้าเห็นทุกสัปดาห์เพื่อรับความคิดเห็นกลับมาเร็วขึ้นแทนที่จะรอจนจบไตรมาสแล้วค่อยส่งทุกอย่างพร้อมกันในครั้งเดียว';

function words(
  preset: 'cloud' | 'text',
  overrides: Partial<OpenResponseControlView> = {},
): OpenResponseControlView {
  const view = quickOpenControl(preset);
  return { ...view, ...overrides } as OpenResponseControlView;
}

test('new words appear in the overlay, and a hidden one leaves', async ({ mount, page }) => {
  const view = words('cloud');
  const component = await mount(scene({ control: null, words: view }));
  const word = page.getByTestId(IDS.word);
  await expect(word).toHaveText(['Curious', 'Excited', 'Unsure']);
  await expect(page.getByTestId(IDS.kind)).toHaveText('Quick poll · One word or a few');
  await expect(page.getByTestId(IDS.answered)).toHaveText('27 answers');

  const more = [...view.entries, { number: 4, text: 'Ready', count: 2, hidden: false }];
  await component.update(scene({ control: null, words: { ...view, entries: more } }));
  await expect(word).toHaveText(['Curious', 'Excited', 'Unsure', 'Ready']);

  const hidden = more.map((one) => (one.text === 'Excited' ? { ...one, hidden: true } : one));
  await component.update(scene({ control: null, words: { ...view, entries: hidden } }));
  await expect(word).toHaveText(['Curious', 'Unsure', 'Ready']);
});

for (const preset of ['cloud', 'text'] as const) {
  const each = preset === 'cloud' ? IDS.word : IDS.answer;
  for (const timer of [false, true]) {
    const beside = timer ? ' beside a countdown' : '';
    test(`${preset}: none, one and 200 fit the card${beside}`, async ({ mount, page }) => {
      const view = words(preset, { entries: [], guests: 0 });
      const component = await mount(scene({ control: null, words: view, timer }));
      await expect(card(page)).toContainText(
        preset === 'cloud' ? 'Words show here.' : 'Answers show here.',
      );
      await expectAllFits(page);

      await component.update(
        scene({
          control: null,
          words: { ...view, guests: 1, entries: openEntries(1, preset) },
          timer,
        }),
      );
      await expect(page.getByTestId(each)).toHaveCount(1);
      await expect(page.getByTestId(IDS.answered)).toHaveText('1 answer');

      await component.update(
        scene({
          control: null,
          words: { ...view, guests: 200, entries: openEntries(200, preset) },
          timer,
        }),
      );
      await expect(page.getByTestId(IDS.answered)).toHaveText('200 answers');
      if (preset === 'text') {
        await expect(page.getByTestId(IDS.latest)).toContainText('of 200');
        await expect(page.getByTestId(each).last()).toBeInViewport();
      } else {
        await expect.poll(() => page.getByTestId(each).count()).toBeGreaterThan(20);
      }
      const box = (await card(page).boundingBox())!;
      const foot = (await page.getByTestId(IDS.state).boundingBox())!;
      expect(foot.y + foot.height).toBeLessThanOrEqual(box.y + box.height);
    });
  }

  test(`${preset}: the small card shows the count`, async ({ mount, page }) => {
    const view = words(preset, { guests: 27 });
    await mount(
      scene({ control: null, words: { ...view, quick: { ...view.quick!, small: true } } }),
    );
    await expect(page.getByTestId(IDS.small)).toContainText('27 answers');
    await expect(page.getByTestId(IDS.card)).toHaveCount(0);
    await expect(page.getByTestId(each)).toHaveCount(0);
  });
}

test('a long answer in Thai wraps inside its card', async ({ mount, page }) => {
  const entries = [{ number: 1, text: THAI, hidden: false }];
  await mount(scene({ control: null, words: words('text', { entries, guests: 1 }) }));
  await expect(page.getByTestId(IDS.answer)).toContainText(THAI);
  await expectAllFits(page);
});

test('screenshot: quick word cloud', async ({ mount, page }) => {
  const entries = [
    'faster',
    'calm',
    'messy',
    'proud',
    'tiring',
    'rushed',
    'smooth',
    'learning',
    'focused',
    'late',
    'steady',
  ].map((text, at) => ({ number: at + 1, text, count: 14 - at, hidden: false }));
  // The words come once the card has its fonts and its size. A cloud packs again when its box changes, from where the
  // last pack put each word, so words that are there while the card settles can end up in either of two places.
  const component = await mount(
    scene({ control: null, words: words('cloud', { entries: [], guests: 0 }) }),
  );
  await expect(page.getByTestId(IDS.words)).toBeVisible();
  await fontsLoaded(page);
  await component.update(scene({ control: null, words: words('cloud', { entries }) }));
  await expect(page.getByTestId(IDS.word)).toHaveCount(entries.length);
  await expect(page.getByTestId(IDS.words)).toHaveAttribute('data-packed', 'true');
  await expect(page).toHaveScreenshot('quick-cloud.png');
});

test('screenshot: quick short text wall', async ({ mount, page }) => {
  const entries = [
    'Smaller merges, reviewed the same day',
    'One customer action at a time',
    THAI,
    'Ship behind a flag',
  ].map((text, at) => ({ number: at + 1, text, hidden: false }));
  await mount(scene({ control: null, words: words('text', { entries, guests: 4 }) }));
  await expect(page.getByTestId(IDS.answer)).toHaveCount(4);
  await fontsLoaded(page);
  await expect(page).toHaveScreenshot('quick-wall.png');
});

test('screenshot: quick word cloud, small card', async ({ mount, page }) => {
  const view = words('cloud');
  await mount(scene({ control: null, words: { ...view, quick: { ...view.quick!, small: true } } }));
  await fontsLoaded(page);
  await expect(page).toHaveScreenshot('quick-words-small.png');
});
