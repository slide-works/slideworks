import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { QA_STRIP_TEST_IDS } from '../../qa/testIds';
import { COUNTDOWN_STRIP_TEST_IDS } from '../../countdown/remote/testIds';
import { pausedWith } from '../../test-support/fixtures/countdown';
import { presentationControl } from '../../test-support/fixtures/presenting';
import {
  quickPollControl,
  quickPollControlState,
} from '../../test-support/fixtures/quickPollStates';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import {
  PLAIN_SLIDE,
  quickPollHarness,
  type QuickPollHarnessOptions,
} from '../../test-support/QuickPollHarness';
import { notesInView } from '../../test-support/remoteInView';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../messages';
import { QUICK_PANEL_TEST_IDS as FORM } from '../presenter/testIds';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { QUICK_STRIP_TEST_IDS as IDS } from './testIds';
import { quickOpenControl } from '../../test-support/fixtures/quickOpenStates';
import { openEntries, stubQuickOpen } from '../../test-support/stubQuickOpen';

// SW-619's quick poll strip on the phone remote: C5's actions in each state, and Save as slide (C9).

type Mount = (
  component: React.JSX.Element,
  options: { hooksConfig: { route: string } },
) => Promise<unknown>;

const here = { slide: PLAIN_SLIDE };
const LONG =
  'Which of these would you rather keep doing for the whole of next quarter, if you could keep only one of them going?';

// Stops the page's timers a moment from now, so they run only when told to.
const pauseClock = async (page: Page) =>
  page.clock.pauseAt((await page.evaluate(() => performance.now())) + 1_000);

async function open(page: Page, mount: unknown, options: Partial<QuickPollHarnessOptions> = {}) {
  await page.clock.install({ time: 0 });
  const quick = await quickPollHarness(page, {
    screen: 'remote',
    view: (view) => {
      view.slides[PLAIN_SLIDE - 1].notes = 'Keep each slice under a week.\n\n'.repeat(12);
    },
    ...options,
  });
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  return quick;
}

type Quick = Awaited<ReturnType<typeof quickPollHarness>>;

const strip = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.strip);
const by = (page: Page, id: string) => strip(page).getByTestId(id);
const sent = (quick: Quick) =>
  quick.calls.filter((call) => call.action !== 'read' && call.action !== 'list');
// Past the time a tap is ignored for after one, or after the strip changes.
const press = async (page: Page, id: string) => {
  await expect(by(page, id)).toBeVisible();
  await page.clock.runFor(600);
  await by(page, id).click();
};

const ACTIONS: string[] = [IDS.close, IDS.reveal, IDS.size, IDS.back, IDS.newRound, IDS.save];

const STATES = [
  {
    state: 'open',
    current: quickPollControl('yesNo', 'open', here),
    actions: [IDS.close, IDS.size] as string[],
  },
  {
    state: 'open with results hidden',
    current: quickPollControl('yesNo', 'hidden', here),
    actions: [IDS.close, IDS.size, IDS.reveal] as string[],
  },
  {
    state: 'small',
    current: { ...quickPollControlState('small'), ...here },
    actions: [IDS.close, IDS.size] as string[],
  },
  {
    state: 'closed',
    current: quickPollControl('yesNo', 'closed', here),
    actions: [IDS.back, IDS.newRound, IDS.save] as string[],
  },
  {
    state: 'closed and waiting to be saved',
    current: { ...quickPollControlState('waiting'), ...here },
    actions: [IDS.back, IDS.newRound] as string[],
  },
];

test.describe('on a phone', () => {
  test.use(PHONE);

  for (const { state, current, actions } of STATES)
    test(`each state of C5 shows only its own actions: ${state}`, async ({ mount, page }) => {
      await open(page, mount, { current });
      await expect(by(page, IDS.fold)).toHaveAttribute('aria-expanded', 'true');
      for (const id of actions) await expectTouchSize(by(page, id));
      for (const id of ACTIONS.filter((other) => !actions.includes(other)))
        await expect(by(page, id)).toHaveCount(0);
      await expect(by(page, IDS.saved)).toHaveCount(current.quick!.saved === 'none' ? 0 : 1);
    });

  test('the line has the state and the count, and folds the strip', async ({ mount, page }) => {
    await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    await expect(by(page, IDS.fold)).toHaveText('Quick poll open · 38 answers');
    await expect(by(page, IDS.result)).toHaveText('Yes68%');
    await by(page, IDS.fold).click();
    await expect(by(page, IDS.close)).toHaveCount(0);
    await expect(by(page, IDS.fold)).toHaveText('Quick poll open · 38 answers');
  });

  for (const [preset, phase, words] of [
    ['rating', 'open', 'Average3.7 of 5'],
    ['number', 'hidden', 'Middle answer38· hidden from the room'],
    ['abcd', 'open', 'Spaces53%'],
  ] as const)
    test(`the leading result: ${preset}`, async ({ mount, page }) => {
      await open(page, mount, { current: quickPollControl(preset, phase, here) });
      await expect(by(page, IDS.result)).toHaveText(words);
    });

  test('a tie names two short answers and counts longer ones', async ({ mount, page }) => {
    const quick = await open(page, mount, {
      current: quickPollControl('yesNo', 'open', { ...here, answered: 4, counts: [2, 2] }),
    });
    await expect(by(page, IDS.result)).toHaveText('Yes and No50% each');
    quick.push(
      quickPollControl('abcd', 'open', {
        ...here,
        options: ['Keep the daily standup', 'Keep the weekly demo to customers', 'C', 'D'],
        answered: 4,
        counts: [2, 2, 0, 0],
        quick: { ...quick.current()!.quick!, preset: 'abcd', typed: true },
      }),
    );
    await expect(by(page, IDS.result)).toHaveText('2 answers tied50% each');
  });

  test('each button sends its own call, and the strip follows', async ({ mount, page }) => {
    const quick = await open(page, mount, {
      current: quickPollControl('yesNo', 'hidden', { ...here, question: 'Who?' }),
    });
    await press(page, IDS.size);
    await expect(by(page, IDS.size)).toHaveText('Show it big');
    await press(page, IDS.reveal);
    await expect(by(page, IDS.reveal)).toHaveCount(0);
    await press(page, IDS.close);
    await expect(by(page, IDS.back)).toBeVisible();
    await expect(strip(page)).toBeFocused();
    await press(page, IDS.save);
    await expect(by(page, IDS.saved)).toHaveText('Saved for later');
    await expect(
      strip(page).getByRole('status').filter({ hasText: 'Saved for later' }),
    ).toHaveCount(1);
    await press(page, IDS.newRound);
    await expect(by(page, IDS.fold)).toHaveText('Quick poll open · 0 answers');
    await expect(by(page, IDS.result)).toContainText('No answers yet');
    await press(page, IDS.close);
    await press(page, IDS.back);
    await expect(strip(page)).toHaveCount(0);
    await expect(page.getByTestId('speaker-next')).toBeFocused();
    expect(sent(quick).map((call) => call.action)).toEqual([
      'size',
      'reveal',
      'close',
      'save',
      'round',
      'close',
      'back',
    ]);
  });

  test('the second tap of a double tap does not press what took its place', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    await press(page, IDS.close);
    await by(page, IDS.back).click();
    await expect(by(page, IDS.back)).toBeVisible();
    expect(sent(quick).map((call) => call.action)).toEqual(['close']);
  });

  test('saving with no question asks for one', async ({ mount, page }) => {
    const quick = await open(page, mount, {
      current: quickPollControl('yesNo', 'closed', { ...here, question: '' }),
    });
    await press(page, IDS.save);
    const field = by(page, FORM.saveQuestion);
    await expect(field).toBeFocused();
    await expect(by(page, IDS.newRound)).toHaveCount(0);
    await field.fill('   ');
    await field.press('Enter');
    await expect(by(page, FORM.saveBlank)).toBeVisible();
    // Long enough that only the form going can still be guarding the buttons.
    await page.clock.runFor(600);
    await by(page, FORM.saveCancel).click();
    await expect(strip(page)).toBeFocused();
    // The second tap of a double tap on Cancel lands on the buttons that came back.
    await by(page, IDS.newRound).click();
    await press(page, IDS.save);
    await field.fill('Who has tried this?');
    await by(page, FORM.saveConfirm).click();
    await expect(by(page, IDS.saved)).toHaveText('Saved for later');
    expect(sent(quick)).toEqual([
      expect.objectContaining({ action: 'save', body: { question: 'Who has tried this?' } }),
    ]);
  });

  test('a refused save keeps the question typed', async ({ mount, page }) => {
    const quick = await open(page, mount, {
      current: quickPollControl('yesNo', 'closed', { ...here, question: '' }),
    });
    await press(page, IDS.save);
    await by(page, FORM.saveQuestion).fill('Who?');
    quick.refuse('save', 'no_answers');
    await by(page, FORM.saveConfirm).click();
    await expect(by(page, IDS.saveError)).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.no_answers);
    await expect(by(page, FORM.saveQuestion)).toHaveValue('Who?');
  });

  test('beside the countdown it starts folded, and the notes keep two lines', async ({
    mount,
    page,
  }) => {
    await open(page, mount, {
      current: quickPollControl('yesNo', 'hidden', here),
      state: { countdown: pausedWith(18 * 60_000) },
    });
    await fontsLoaded(page);
    await expect(page.getByTestId(COUNTDOWN_STRIP_TEST_IDS.strip)).toBeVisible();
    await expect(by(page, IDS.fold)).toHaveAttribute('aria-expanded', 'false');
    expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
    await expectUncovered(page.getByTestId('speaker-next'));
  });

  test('Next moves the talk and the remote sends nothing extra', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    await page.getByTestId('speaker-next').click();
    await expect.poll(() => quick.hub.updates.length).toBe(1);
    await expect(strip(page)).toHaveCount(0);
    expect(sent(quick)).toEqual([]);
  });

  test('with another phone in control every action is off', async ({ mount, page }) => {
    const quick = await open(page, mount, {
      current: quickPollControl('yesNo', 'hidden', here),
    });
    await expect(by(page, IDS.close)).toBeEnabled();
    quick.hub.pushPresentationControl({ ...presentationControl(), deckId: quick.deckId });
    for (const id of [IDS.fold, IDS.close, IDS.size, IDS.reveal])
      await expect(by(page, id)).toBeDisabled();
  });

  test('with another phone in control the save form is off', async ({ mount, page }) => {
    const quick = await open(page, mount, {
      current: quickPollControl('yesNo', 'closed', { ...here, question: '' }),
    });
    await press(page, IDS.save);
    quick.hub.pushPresentationControl({ ...presentationControl(), deckId: quick.deckId });
    for (const id of [FORM.saveQuestion, FORM.saveConfirm, FORM.saveCancel])
      await expect(by(page, id)).toBeDisabled();
  });

  test('a reconnect while the poll is open shows it again', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    const reads = () => quick.calls.filter((call) => call.action === 'read').length;
    const before = reads();
    quick.hub.drop();
    await expect.poll(reads).toBeGreaterThan(before);
    await expect(page.getByTestId('speaker-page')).toHaveAttribute('data-status', 'live');
    await expect(by(page, IDS.fold)).toHaveText('Quick poll open · 38 answers');
    await press(page, IDS.close);
    await expect(by(page, IDS.back)).toBeVisible();
  });

  test('a reconnect after it was closed elsewhere shows the result', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    await expect(by(page, IDS.close)).toBeVisible();
    quick.set(quickPollControl('yesNo', 'closed', { ...here, seq: 2000 }));
    quick.hub.drop();
    await expect(by(page, IDS.fold)).toHaveText('Quick poll closed · 38 answers');
    await expect(by(page, IDS.close)).toHaveCount(0);
    await expect(by(page, IDS.back)).toBeVisible();
  });
});

for (const { name, device, size } of [
  { name: '320 px', device: SMALL_PHONE, size: '100%' },
  { name: '320 px and 200 % text', device: SMALL_PHONE, size: '200%' },
  { name: 'sideways', device: SIDEWAYS, size: '100%' },
]) {
  test.describe(name, () => {
    test.use(device);

    test('it starts folded, keeps Next and the notes, and can be opened', async ({
      mount,
      page,
    }) => {
      await open(page, mount, {
        current: quickPollControl('abcd', 'closed', {
          ...here,
          question: LONG,
          options: [
            'An answer that is exactly as long as an answer may be typed ok',
            'b',
            'c',
            'd',
          ],
          counts: [30, 3, 2, 1],
        }),
        state: { countdown: pausedWith(18 * 60_000) },
      });
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
      await fontsLoaded(page);
      await expect(by(page, IDS.fold)).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByTestId(COUNTDOWN_STRIP_TEST_IDS.strip)).toBeVisible();
      await expectUncovered(page.getByTestId('speaker-next'));
      if (size === '100%') expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
      await by(page, IDS.fold).click();
      for (const id of [IDS.back, IDS.newRound, IDS.save]) {
        await by(page, id).evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await expectTouchSize(by(page, id));
        await expectUncovered(by(page, id));
      }
      // The strip's own width: at 200% the remote's clock line is wider than the screen with or without it.
      const box = await strip(page).evaluate((el) => ({
        over: el.scrollWidth - el.clientWidth,
        right: el.getBoundingClientRect().right,
      }));
      expect(box.over).toBeLessThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(device.viewport.width);
      if (size === '100%') await expectNoSidewaysScroll(page);
      await expectUncovered(page.getByTestId('speaker-next'));
    });

    test('a refused action is on screen and announced once', async ({ mount, page }) => {
      const quick = await open(page, mount, {
        current: quickPollControl('yesNo', 'open', here),
      });
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
      await by(page, IDS.fold).click();
      quick.refuse('close', 'wrong_phase');
      await press(page, IDS.close);
      const error = page.getByTestId('speaker-error');
      await expect(error).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.wrong_phase);
      await expectUncovered(error);
      await expect(page.locator('[role="alert"]')).toHaveCount(1);
    });
  });
}

test.describe('screenshots', () => {
  test.use(SMALL_PHONE);

  for (const phase of ['open', 'closed'] as const)
    test(`screenshot: quick poll strip ${phase} on a phone`, async ({ mount, page }) => {
      await open(page, mount, {
        current: quickPollControl('yesNo', phase === 'open' ? 'hidden' : 'closed', here),
      });
      await fontsLoaded(page);
      await by(page, IDS.fold).click();
      await by(page, IDS.result).scrollIntoViewIfNeeded();
      await page.getByTestId('speaker-middle').evaluate((el) => (el.scrollTop = el.scrollHeight));
      await expect(page).toHaveScreenshot(`quick-strip-${phase}.png`);
    });
});

// A keyboard on the screen: the visual viewport loses its height, and the layout viewport keeps it.
const openKeyboard = (page: Page, height: number) =>
  page.evaluate((keyboard) => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', {
      configurable: true,
      get: () => window.innerHeight - keyboard,
    });
    viewport.dispatchEvent(new Event('resize'));
  }, height);

for (const { device, keyboard } of [
  { device: SMALL_PHONE, keyboard: 253 },
  { device: { hasTouch: true, viewport: { width: 360, height: 740 } }, keyboard: 300 },
]) {
  const { width, height } = device.viewport;
  test.describe(`saving with the keyboard up at ${width}x${height}`, () => {
    test.use(device);

    for (const by_ of ['Enter', 'the button'] as const)
      test(`a save refused after ${by_} says why above the keyboard`, async ({ mount, page }) => {
        const quick = await open(page, mount, {
          current: quickPollControl('yesNo', 'closed', { ...here, question: '' }),
        });
        await fontsLoaded(page);
        if ((await by(page, IDS.fold).getAttribute('aria-expanded')) === 'false')
          await by(page, IDS.fold).click();
        await press(page, IDS.save);
        const field = by(page, FORM.saveQuestion);
        await openKeyboard(page, keyboard);
        await field.fill('Who?');
        quick.refuse('save', 'no_answers');
        if (by_ === 'Enter') await field.press('Enter');
        else await by(page, FORM.saveConfirm).click();

        const error = by(page, IDS.saveError);
        await expect(error).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.no_answers);
        await expect(field).toBeFocused();
        await expect(field).toHaveValue('Who?');
        // Said once, by the field.
        await expect(page.locator('[role="alert"]')).toHaveCount(1);
        await expect(page.getByTestId('speaker-error')).toHaveCount(0);
        for (const shown of [error, field]) {
          await expectUncovered(shown);
          const box = (await shown.boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(height - keyboard);
        }

        // Read there, so closing the form doesn't say it again.
        await by(page, FORM.saveCancel).click();
        await expect(page.locator('[role="alert"]')).toHaveCount(0);
      });
  });
}

test.describe('beside another strip', () => {
  test.use(PHONE);

  const current = quickPollControl('yesNo', 'open', here);
  const questions = (page: Page) => page.getByTestId(QA_STRIP_TEST_IDS.fold);

  for (const late of [false, true])
    test(`it starts folded${late ? ', also when the questions arrive after it' : ''}`, async ({
      mount,
      page,
    }) => {
      await page.clock.install();
      const quick = await quickPollHarness(page, {
        screen: 'remote',
        current,
        view: (view) => {
          view.slides[PLAIN_SLIDE - 1].notes = 'Keep each slice under a week.\n\n'.repeat(12);
        },
      });
      const qa = await stubQaControlApi(page, quick.deckId);
      const held = late ? qa.hold('read') : null;
      await (mount as unknown as Mount)(<AppRoutes />, quick.route);
      await quick.ready();
      if (held) {
        await expect(by(page, IDS.fold)).toHaveAttribute('aria-expanded', 'true');
        await expect(questions(page)).toHaveCount(0);
        held.release();
      }

      await expect(questions(page)).toBeVisible();
      await expect(by(page, IDS.fold)).toHaveAttribute('aria-expanded', 'false');
      await fontsLoaded(page);
      expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
      // The speaker's own tap opens it, and it stays open.
      await by(page, IDS.fold).click();
      await expect(by(page, IDS.close)).toBeVisible();
    });

  test('the questions arriving under a finger do not fold it', async ({ mount, page }) => {
    await page.clock.install();
    const quick = await quickPollHarness(page, { screen: 'remote', current });
    const qa = await stubQaControlApi(page, quick.deckId);
    const held = qa.hold('read');
    await (mount as unknown as Mount)(<AppRoutes />, quick.route);
    await quick.ready();
    await expect(by(page, IDS.close)).toBeVisible();
    await page.clock.runFor(600);

    await by(page, IDS.close).hover();
    await page.mouse.down();
    held.release();
    await expect(questions(page)).toBeVisible();
    await page.mouse.up();
    await expect.poll(() => sent(quick).map((call) => call.action)).toEqual(['close']);
  });
});

test.describe('with the browser at twice the text size', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a tall phone starts it folded', async ({ mount, page }) => {
    const browser = await page.context().newCDPSession(page);
    await browser.send('Page.enable');
    const textSize = (standard: number) =>
      browser.send('Page.setFontSizes', { fontSizes: { standard } });
    await textSize(32);
    try {
      await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
      await expect(by(page, IDS.fold)).toHaveAttribute('aria-expanded', 'false');
    } finally {
      // The page is kept for the next test.
      await textSize(16);
    }
  });
});

test.describe('the tap guard', () => {
  test.use(PHONE);

  test('after a size change only the size button ignores a tap', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('yesNo', 'hidden', here) });
    await expect(by(page, IDS.size)).toBeVisible();
    await pauseClock(page);
    await page.clock.runFor(600);
    await by(page, IDS.size).click();
    await expect(by(page, IDS.size)).toHaveText('Show it big');
    await by(page, IDS.size).click();
    await by(page, IDS.reveal).click();
    await expect(by(page, IDS.reveal)).toHaveCount(0);
    expect(sent(quick).map((call) => call.action)).toEqual(['size', 'reveal']);
  });

  test('a phase that changes under the finger still takes no tap', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    await expect(by(page, IDS.size)).toBeVisible();
    await pauseClock(page);
    await page.clock.runFor(600);
    await by(page, IDS.size).click();
    await expect(by(page, IDS.size)).toHaveText('Show it big');
    quick.push(quickPollControl('yesNo', 'closed', here));
    await by(page, IDS.newRound).click();
    await page.clock.runFor(600);
    await by(page, IDS.back).click();
    await expect(strip(page)).toHaveCount(0);
    expect(sent(quick).map((call) => call.action)).toEqual(['size', 'back']);
  });

  test('a button looks pressed under the finger', async ({ mount, page }) => {
    await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
    for (const id of [IDS.close, IDS.size]) {
      const look = () => by(page, id).evaluate((el) => getComputedStyle(el).backgroundColor);
      await expect(by(page, id)).toBeVisible();
      const before = await look();
      await by(page, id).hover();
      await page.mouse.down();
      expect(await look()).not.toBe(before);
      // Let go beside it, so nothing is pressed.
      await page.mouse.move(1, 1);
      await page.mouse.up();
    }
  });
});

// SW-619 C11: the same strip for a word cloud and short text.
async function openWords(page: Page, mount: unknown, view: ReturnType<typeof quickOpenControl>) {
  await page.clock.install({ time: 0 });
  const quick = await quickPollHarness(page, { screen: 'remote' });
  const words = await stubQuickOpen(page, quick, view);
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  // A small phone has no room for the strip open: the line opens it.
  await by(page, IDS.fold).click();
  return { quick, words };
}

test.describe('a word cloud on a small phone', () => {
  test.use(SMALL_PHONE);

  for (const [sample, actions] of [
    ['open', [IDS.close, IDS.size]],
    ['closed', [IDS.back, IDS.newRound, IDS.save]],
  ] as const)
    test(`each state of C5 shows only its own actions, with no Reveal: words ${sample}`, async ({
      mount,
      page,
    }) => {
      await openWords(page, mount, quickOpenControl('cloud', sample));
      await expect(by(page, IDS.entry)).toHaveCount(3);
      for (const id of actions) await expectTouchSize(by(page, id));
      for (const id of ACTIONS.filter((other) => !(actions as readonly string[]).includes(other)))
        await expect(by(page, id)).toHaveCount(0);
      await expect(by(page, IDS.result)).toHaveCount(0);
      await expectNoSidewaysScroll(page);
    });

  test('a hidden word stays, marked, and focus stays on its button', async ({ mount, page }) => {
    const { words } = await openWords(page, mount, quickOpenControl('cloud'));
    const row = by(page, IDS.entry).filter({ hasText: 'Excited' });
    const toggle = row.getByTestId(IDS.entryToggle);
    await expectTouchSize(toggle);
    await page.clock.runFor(600);
    await toggle.click();
    await expect(toggle).toHaveText('Restore');
    await expect(toggle).toBeFocused();
    await expect(row).toContainText('Hidden');
    expect(words.changes.map((change) => change.action)).toEqual(['hide']);
  });

  test('a refused hide says why over Next', async ({ mount, page }) => {
    const { words } = await openWords(page, mount, quickOpenControl('cloud'));
    words.refuseChange();
    await page.clock.runFor(600);
    await by(page, IDS.entry).first().getByTestId(IDS.entryToggle).click();
    await expect(page.getByTestId('speaker-error')).toHaveText('That changed on another screen.');
  });

  test('200 answers leave Next on screen', async ({ mount, page }) => {
    const view = quickOpenControl('text');
    await openWords(page, mount, { ...view, guests: 200, entries: openEntries(200, 'text') });
    await expect(by(page, IDS.entry)).toHaveCount(200);
    await expect(page.getByRole('button', { name: /^Next/ })).toBeInViewport({ ratio: 1 });
  });
});

test.describe('a finger on the list', () => {
  test.use({ ...SMALL_PHONE, hasTouch: true });

  test('a tap where an arriving answer has moved the rows hides nothing else', async ({
    mount,
    page,
  }) => {
    const view = quickOpenControl('text');
    const { words } = await openWords(page, mount, {
      ...view,
      guests: 2,
      entries: openEntries(2, 'text'),
    });
    // The click that opened the strip left the mouse where the list is now, and a phone has none.
    await page.mouse.move(0, 0);
    const rows = by(page, IDS.entry);
    await expect(rows).toHaveText([/answer2/, /answer1/]);
    await page.clock.runFor(600);
    await pauseClock(page);
    const aimed = rows.filter({ hasText: 'answer2' }).getByTestId(IDS.entryToggle);
    // The first row, which is in view: a list this short clips the ones further down.
    await expect(aimed).toBeInViewport({ ratio: 0.9 });
    const box = (await aimed.boundingBox())!;

    words.set({ guests: 3, entries: openEntries(3, 'text') });
    await expect(rows).toHaveCount(3);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.clock.runFor(100);
    expect(words.changes).toEqual([]);

    // Once the rows have settled a tap counts, and it names the row it lands on. The row aimed at is a place lower now,
    // far enough from the first tap that the browser doesn't count the two as a double one.
    await page.clock.runFor(1_100);
    await page.clock.resume();
    await aimed.tap();
    await expect(aimed).toHaveText('Restore');
    expect(words.changes.map((change) => change.number)).toEqual([2]);

    // The tap leaves its focus on the button, which holds nothing back.
    words.set({ guests: 4, entries: openEntries(4, 'text') });
    await expect(rows).toHaveCount(4);
  });
});

test('a refused hide is said in place of an older message of the page', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const quick = await quickPollHarness(page, { screen: 'remote' });
  const words = await stubQuickOpen(page, quick, quickOpenControl('cloud'));
  await page.route(`**/api/decks/${quick.deckId}/live/look`, (route) =>
    route.fulfill({ status: 500, json: { error: 'no' } }),
  );
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  await page.getByTestId('speaker-join-bar').click();
  await expect(page.getByTestId('speaker-error')).toContainText("Couldn't change the join code");
  if ((await by(page, IDS.entry).count()) === 0) await by(page, IDS.fold).click();
  await page.clock.runFor(600);

  words.refuseChange();
  await by(page, IDS.entry).first().getByTestId(IDS.entryToggle).click();

  await expect(page.getByTestId('speaker-error')).toHaveText('That changed on another screen.');
});
