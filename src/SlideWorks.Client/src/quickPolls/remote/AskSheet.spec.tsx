import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { presentationControl } from '../../test-support/fixtures/presenting';
import { quickPollControl } from '../../test-support/fixtures/quickPollStates';
import {
  expectDialogFits,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import { OWN_POLL_SLIDE, PLAIN_SLIDE, quickPollHarness } from '../../test-support/QuickPollHarness';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../messages';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { PRESETS } from '../presenter/presets';
import { ASK_SHEET_TEST_IDS as IDS, askTileTestId, QUICK_STRIP_TEST_IDS } from './testIds';

// SW-619's Ask the room sheet on the phone remote (C7).

type Mount = (
  component: React.JSX.Element,
  options: { hooksConfig: { route: string } },
) => Promise<unknown>;

// Stops the page's timers a moment from now, so they run only when told to.
const pauseClock = async (page: Page) =>
  page.clock.pauseAt((await page.evaluate(() => performance.now())) + 1_000);

async function open(page: Page, mount: unknown) {
  const quick = await quickPollHarness(page, { screen: 'remote' });
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  await page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk).click();
  await expect(sheet(page)).toBeVisible();
  return quick;
}

const sheet = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.sheet);
const tile = (page: Page, preset: string) => page.getByTestId(askTileTestId(preset));
const question = (page: Page) => page.getByTestId(IDS.question);
// Whether a tap in the middle of it would reach it.
const takesTaps = (locator: Locator) =>
  locator.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
const starts = (quick: { calls: { action: string }[] }) =>
  quick.calls.filter((call) => call.action === 'start');

test.describe('on a phone', () => {
  test.use(PHONE);

  test('Ask the room then a tile starts the poll with the typed question', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount);
    await expect(page.getByRole('group', { name: 'Answers' })).toBeFocused();
    await question(page).fill('  Who has tried this?  ');
    await tile(page, 'yesNo').click();

    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toBeVisible();
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk)).toBeFocused();
    expect(starts(quick)).toEqual([
      {
        action: 'start',
        body: { slide: PLAIN_SLIDE, preset: 'yesNo', question: 'Who has tried this?' },
      },
    ]);
  });

  test('every preset has a tile, and with no question none is sent', async ({ mount, page }) => {
    const quick = await open(page, mount);
    for (const { preset, name } of PRESETS) {
      await expect(tile(page, preset)).toContainText(name);
      await expectTouchSize(tile(page, preset));
    }
    await expect(tile(page, 'number')).toContainText('0 to 100');
    await tile(page, 'number').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(starts(quick)).toEqual([
      { action: 'start', body: { slide: PLAIN_SLIDE, preset: 'number' } },
    ]);
  });

  test('a double tap on a tile sends one start', async ({ mount, page }) => {
    const quick = await open(page, mount);
    const held = quick.hold('start');
    await tile(page, 'agree').dblclick();
    // Forced: Playwright holds a tap back from a tile marked aria-disabled, and a thumb does not.
    await tile(page, 'rating').click({ force: true });
    await expect(tile(page, 'rating')).toHaveAttribute('aria-disabled', 'true');
    held.release();
    await expect(sheet(page)).toHaveCount(0);
    expect(starts(quick)).toHaveLength(1);
  });

  test('Cancel, Esc and a tap beside close it and send nothing', async ({ mount, page }) => {
    const quick = await open(page, mount);
    const button = page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk);
    for (const close of [
      () => page.getByTestId(IDS.cancel).click(),
      () => page.keyboard.press('Escape'),
      () => page.mouse.click(10, 10),
    ]) {
      await expect(sheet(page)).toBeVisible();
      await close();
      await expect(sheet(page)).toHaveCount(0);
      await expect(button).toBeFocused();
      await button.click();
    }
    expect(starts(quick)).toEqual([]);
  });

  test('a refused start shows in the sheet, announced once, and keeps the question', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount);
    await question(page).fill('Who?');
    quick.refuse('start', 'slide_moved');
    await tile(page, 'yesNo').click();

    const error = page.getByTestId(IDS.error);
    await expect(error).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.slide_moved);
    await expectUncovered(error);
    // The page's own line stays quiet: a modal sheet hides it from everyone but the count.
    await expect(page.locator('[role="alert"]')).toHaveCount(1);
    await expect(question(page)).toHaveValue('Who?');

    // Read there, so closing doesn't say it again, and the next sheet opens without it.
    await page.getByTestId(IDS.cancel).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    await page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk).click();
    await expect(sheet(page)).toBeVisible();
    await expect(error).toHaveCount(0);
  });

  test('a failure from before is gone as the sheet opens', async ({ mount, page }) => {
    const quick = await open(page, mount);
    quick.refuse('start', 'slide_moved');
    await tile(page, 'yesNo').click();
    await expect(page.getByTestId(IDS.error)).toBeVisible();
    // Another phone takes control, which closes the sheet with the failure still held.
    quick.hub.pushPresentationControl({ ...presentationControl(), deckId: quick.deckId });
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId('speaker-error')).toHaveText(
      QUICK_POLL_REFUSAL_MESSAGES.slide_moved,
    );
  });

  test('with another phone in control the sheet closes and Ask the room is off', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount);
    quick.hub.pushPresentationControl({ ...presentationControl(), deckId: quick.deckId });
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk)).toBeDisabled();
  });

  test('Done in the question keeps it and leaves the field', async ({ mount, page }) => {
    const quick = await open(page, mount);
    await question(page).fill('Who?');
    await question(page).press('Enter');
    await expect(page.getByRole('group', { name: 'Answers' })).toBeFocused();
    await expect(question(page)).toHaveValue('Who?');
    expect(starts(quick)).toEqual([]);
  });
});

test.describe('on a small phone', () => {
  test.use(SMALL_PHONE);

  test('with the keyboard open every tile can still be tapped', async ({ mount, page }) => {
    const quick = await open(page, mount);
    await question(page).fill('How confident are you that this ships by Friday? '.repeat(3));
    // What is left above a keyboard on a 568 px screen.
    await page.setViewportSize({ width: 320, height: 320 });
    for (const { preset } of PRESETS) {
      await expect(tile(page, preset)).toBeInViewport({ ratio: 1 });
      await expectTouchSize(tile(page, preset));
    }
    await expect(page.getByTestId(IDS.cancel)).toBeInViewport({ ratio: 1 });
    await tile(page, 'number').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(starts(quick)).toHaveLength(1);
  });

  test('at 200 % text nothing is cut sideways and each tile can be reached', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await fontsLoaded(page);
    await expectDialogFits(sheet(page), page.getByTestId(IDS.cancel));
    for (const { preset } of PRESETS) {
      await tile(page, preset).scrollIntoViewIfNeeded();
      await expectUncovered(tile(page, preset));
    }
    await tile(page, 'yesNoNotSure').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(starts(quick)).toHaveLength(1);
  });

  test('screenshot: ask the room sheet on a phone', async ({ mount, page }) => {
    await open(page, mount);
    await fontsLoaded(page);
    await expect(page).toHaveScreenshot('ask-room-sheet.png');
  });
});

test.describe('held sideways', () => {
  test.use(SIDEWAYS);

  test('all of the sheet is on screen', async ({ mount, page }) => {
    await open(page, mount);
    await fontsLoaded(page);
    for (const { preset } of PRESETS) await expect(tile(page, preset)).toBeInViewport({ ratio: 1 });
    await expect(question(page)).toBeInViewport({ ratio: 1 });
  });
});

// A quick poll that is already on keeps the sheet shut.
test.describe('with a quick poll on', () => {
  test.use(PHONE);

  test('Ask the room opens nothing', async ({ mount, page }) => {
    const quick = await quickPollHarness(page, {
      screen: 'remote',
      current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
    });
    await (mount as unknown as Mount)(<AppRoutes />, quick.route);
    await quick.ready();
    const button = page.getByTestId(QUICK_POLL_TEST_IDS.remoteAsk);
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await button.click({ force: true });
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
  });
});

// The second tap of a double tap, when the start is answered between the two: the sheet has gone, and the tap is on the
// page. Number and A / B / C / D lie over Previous and Next.
for (const viewport of [SMALL_PHONE.viewport, PHONE.viewport, { width: 390, height: 844 }]) {
  test.describe(`at ${viewport.width}x${viewport.height}`, () => {
    test.use({ hasTouch: true, viewport });

    for (const preset of ['number', 'abcd'] as const)
      test(`a double tap on ${preset} starts one poll and moves nothing`, async ({
        mount,
        page,
      }) => {
        await page.clock.install({ time: 0 });
        const quick = await open(page, mount);
        await fontsLoaded(page);
        const box = (await tile(page, preset).boundingBox())!;
        const tap = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        // From here the page's timers run only when told to.
        await pauseClock(page);
        const held = quick.hold('start');

        await tap();
        held.release();
        await expect(sheet(page)).toHaveCount(0);
        await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toBeVisible();
        await tap();

        // Nothing under the sheet can be tapped yet.
        const under = ['speaker-previous', 'speaker-next', 'speaker-slides', 'speaker-blackout'];
        const covered: boolean[] = [];
        for (const id of under) covered.push(!(await takesTaps(page.getByTestId(id))));
        // Not waited for: a move sent by the second tap would have taken the strip away.
        const fold = page.getByTestId(QUICK_STRIP_TEST_IDS.fold);
        covered.push((await fold.count()) === 1 && !(await takesTaps(fold)));

        // A moment later the page takes taps again. Moves arrive in order, so one the second tap sent is ahead of this
        // one.
        await page.clock.runFor(500);
        await page.getByTestId('speaker-blackout').click();
        await expect.poll(() => quick.hub.updates.at(-1)?.black).toBe(true);
        expect(quick.hub.updates).toHaveLength(1);
        expect(starts(quick)).toHaveLength(1);
        expect(quick.calls.filter((call) => call.action === 'back')).toEqual([]);
        expect(quick.current()?.phase).toBe('open');
        expect(covered).toEqual([true, true, true, true, true]);
      });
  });
}

test.describe('while a start is on its way', () => {
  test.use(PHONE);

  test('Cancel is off and says so, and the sheet stays', async ({ mount, page }) => {
    const quick = await open(page, mount);
    const cancel = page.getByTestId(IDS.cancel);
    const held = quick.hold('start');
    await tile(page, 'yesNo').click();
    await expect(cancel).toHaveText('Starting…');
    await expect(cancel).toHaveAttribute('aria-disabled', 'true');

    // Forced: Playwright holds a tap back from a button marked aria-disabled, and a thumb does not.
    await cancel.click({ force: true });
    await page.keyboard.press('Escape');
    await page.mouse.click(10, 10);
    await expect(sheet(page)).toBeVisible();

    held.release();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toBeVisible();
  });

  // A start the server hasn't answered, with the page's timers stopped: they run only when told to.
  const hang = async (page: Page, mount: unknown, refusal?: string) => {
    await page.clock.install({ time: 0 });
    const quick = await open(page, mount);
    await pauseClock(page);
    if (refusal) quick.refuse('start', refusal);
    const held = quick.hold('start');
    await tile(page, 'yesNo').click();
    await expect(page.getByTestId(IDS.cancel)).toHaveText('Starting…');
    return { quick, held };
  };

  test('a start that hangs gives Cancel back after 3 s, and Next then moves', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(SMALL_PHONE.viewport);
    const { quick } = await hang(page, mount);
    const cancel = page.getByTestId(IDS.cancel);
    const { x, y, width, height } = (await cancel.boundingBox())!;
    await page.clock.runFor(2_900);
    await expect(cancel).toHaveText('Starting…');
    await page.clock.runFor(100);
    await expect(cancel).toHaveText('Cancel');
    await expect(cancel).not.toHaveAttribute('aria-disabled');
    await expect(sheet(page).getByRole('status')).toHaveText('Still starting…');

    // Where the finger was waiting, not wherever the button has gone.
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(sheet(page)).toHaveCount(0);
    await page.getByTestId('speaker-next').click();
    await expect.poll(() => quick.hub.updates.length).toBe(1);
  });

  test('at 200 % text nothing is cut sideways while a start hangs', async ({ mount, page }) => {
    await page.setViewportSize(SMALL_PHONE.viewport);
    await hang(page, mount);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await fontsLoaded(page);
    await page.clock.runFor(3_000);
    await expect(sheet(page).getByRole('status')).toHaveText('Still starting…');
    await expectDialogFits(sheet(page), page.getByTestId(IDS.cancel));
    await expectUncovered(page.getByTestId(IDS.cancel));
  });

  for (const [way, leave] of [
    ['Esc', (page: Page) => page.keyboard.press('Escape')],
    ['a tap beside', (page: Page) => page.mouse.click(10, 10)],
  ] as const)
    test(`a start that hangs lets ${way} close the sheet after 3 s`, async ({ mount, page }) => {
      await hang(page, mount);
      await page.clock.runFor(3_000);
      await leave(page);
      await expect(sheet(page)).toHaveCount(0);
    });

  test('a poll that opens after Cancel shows in the strip', async ({ mount, page }) => {
    const { held } = await hang(page, mount);
    await page.clock.runFor(3_000);
    await page.getByTestId(IDS.cancel).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toHaveCount(0);
    held.release();
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.strip)).toBeVisible();
  });

  test('a start refused after Cancel says why on the page', async ({ mount, page }) => {
    const { held } = await hang(page, mount, 'slide_moved');
    await page.clock.runFor(3_000);
    await page.getByTestId(IDS.cancel).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId('speaker-error')).toHaveCount(0);
    held.release();
    await expect(page.getByTestId('speaker-error')).toHaveText(
      QUICK_POLL_REFUSAL_MESSAGES.slide_moved,
    );
  });

  test('a slide with its own question takes the sheet and covers the page a moment', async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    const quick = await open(page, mount);
    await pauseClock(page);
    quick.moveTo(OWN_POLL_SLIDE);
    await expect(sheet(page)).toHaveCount(0);
    const next = page.getByTestId('speaker-next');
    expect(await takesTaps(next)).toBe(false);
    await page.clock.runFor(500);
    await expect.poll(() => takesTaps(next)).toBe(true);
  });

  test('a refused start gives Cancel back', async ({ mount, page }) => {
    const quick = await open(page, mount);
    quick.refuse('start', 'slide_moved');
    await tile(page, 'yesNo').click();
    await expect(page.getByTestId(IDS.error)).toBeVisible();
    await expect(page.getByTestId(IDS.cancel)).toHaveText('Cancel');
    await page.getByTestId(IDS.cancel).click();
    await expect(sheet(page)).toHaveCount(0);
  });

  test('after Cancel the page takes a tap at once', async ({ mount, page }) => {
    await page.clock.install({ time: 0 });
    const quick = await open(page, mount);
    await pauseClock(page);
    await page.getByTestId(IDS.cancel).click();
    await expect(sheet(page)).toHaveCount(0);
    await page.getByTestId('speaker-next').click();
    await expect.poll(() => quick.hub.updates.length).toBe(1);
  });
});

test.describe('at 320 px with 200 % text', () => {
  test.use(SMALL_PHONE);

  test('the eight presets can all be reached, with no sideways scroll', async ({ mount, page }) => {
    await open(page, mount);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    for (const preset of ['yesNo', 'number', 'cloud', 'text']) {
      const tile = page.getByTestId(askTileTestId(preset));
      await tile.scrollIntoViewIfNeeded();
      await expect(tile).toBeInViewport({ ratio: 1 });
    }
    const sheet = page.getByTestId(QUICK_POLL_TEST_IDS.sheet);
    expect(await sheet.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
  });

  test('screenshot: ask the room sheet in large text', async ({ mount, page }) => {
    await open(page, mount);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fontsLoaded(page);
    await expect(page).toHaveScreenshot('ask-room-sheet-large-text.png');
  });
});
