import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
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
import { PLAIN_SLIDE, quickPollHarness } from '../../test-support/QuickPollHarness';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../messages';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { PRESETS } from '../presenter/presets';
import { ASK_SHEET_TEST_IDS as IDS, askTileTestId } from './testIds';

// SW-619's Ask the room sheet on the phone remote (C7).

type Mount = (
  component: React.JSX.Element,
  options: { hooksConfig: { route: string } },
) => Promise<unknown>;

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
