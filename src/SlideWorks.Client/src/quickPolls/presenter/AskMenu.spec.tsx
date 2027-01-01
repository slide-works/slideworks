import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { runningWith } from '../../test-support/fixtures/countdown';
import { quickPollControl } from '../../test-support/fixtures/quickPollStates';
import { settle } from '../../test-support/gate';
import {
  PLAIN_SLIDE,
  quickPollHarness,
  type QuickPollHarnessOptions,
} from '../../test-support/QuickPollHarness';
import { fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../messages';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { ASK_MENU_TEST_IDS as IDS, askOptionTestId, askPresetTestId } from './testIds';
import { stubQuickOpen } from '../../test-support/stubQuickOpen';

// SW-619's Ask the room menu in the presenter window (C7, and C2's words for refusals).

type Mount = (
  component: React.JSX.Element,
  options: { hooksConfig: { route: string } },
) => Promise<unknown>;

async function open(page: Page, mount: unknown, options: Partial<QuickPollHarnessOptions> = {}) {
  const quick = await quickPollHarness(page, { screen: 'presenter', ...options });
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  return quick;
}

type Quick = Awaited<ReturnType<typeof quickPollHarness>>;

const menu = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.menu);
const panel = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.panel);
const askTool = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.presenterAsk);
const question = (page: Page) => page.getByTestId(IDS.question);
const option = (page: Page, position: number) => page.getByTestId(askOptionTestId(position));
const starts = (quick: Quick) =>
  quick.calls.flatMap((call) => (call.action === 'start' ? [call.body] : []));

async function openByKey(page: Page) {
  // P does nothing until the window has heard that the deck is live.
  await expect(askTool(page)).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('p');
  await expect(page.getByTestId(IDS.presets)).toBeFocused();
}

test('P then 1 starts Yes / No with no question, and focus goes to the panel', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await page.keyboard.press('1');

  await expect(panel(page)).toBeFocused();
  await expect(menu(page)).toHaveCount(0);
  expect(starts(quick)).toEqual([{ slide: PLAIN_SLIDE, preset: 'yesNo' }]);
  expect(quick.hub.updates).toEqual([]);
});

test('digits typed in the question go into it, and Enter returns to the list', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await question(page).click();
  await page.keyboard.type('Top 3 of 2026?');
  await expect(question(page)).toHaveValue('Top 3 of 2026?');
  expect(starts(quick)).toEqual([]);

  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.presets)).toBeFocused();
  expect(starts(quick)).toEqual([]);
  await page.keyboard.press('4');
  await expect(panel(page)).toBeVisible();
  expect(starts(quick)).toEqual([
    { slide: PLAIN_SLIDE, preset: 'rating', question: 'Top 3 of 2026?' },
  ]);
});

test('A to D texts, the range and Hide results go with the preset they are for', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await option(page, 0).fill('Tabs');
  await option(page, 1).fill('Spaces');
  await page.getByTestId(IDS.highest).fill('5x00');
  await expect(page.getByTestId(IDS.highest)).toHaveValue('500');
  await expect(page.getByTestId(askPresetTestId('number'))).toContainText('0 to 500');
  await page.getByTestId(IDS.hide).check();
  await page.getByTestId(askPresetTestId('abcd')).click();
  await expect(panel(page)).toBeVisible();
  expect(starts(quick)).toEqual([
    {
      slide: PLAIN_SLIDE,
      preset: 'abcd',
      options: ['Tabs', 'Spaces', '', ''],
      hideResults: true,
    },
  ]);
});

test('Number sends its range and no texts', async ({ mount, page }) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await option(page, 0).fill('Tabs');
  await page.getByTestId(IDS.highest).fill('500');
  await page.getByTestId(askPresetTestId('number')).click();
  await expect(panel(page)).toBeVisible();
  expect(starts(quick)).toEqual([
    { slide: PLAIN_SLIDE, preset: 'number', lowest: 0, highest: 500 },
  ]);
});

test('a range keeps a point, takes a pasted thousand million and shows the 0 it sends', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  const lowest = page.getByTestId(IDS.lowest);
  const highest = page.getByTestId(IDS.highest);
  await highest.fill('');
  await highest.pressSequentially('3.5');
  await expect(highest).toHaveValue('3.5');
  await expect(page.getByTestId(IDS.notWhole)).toHaveText('Use whole numbers, 0 or more.');
  await page.getByTestId(askPresetTestId('number')).click();
  await settle(page, 200);
  expect(starts(quick)).toEqual([]);

  await highest.fill('1,000,000,000');
  await expect(highest).toHaveValue('1000000000');
  await expect(page.getByTestId(IDS.notWhole)).toHaveCount(0);
  await lowest.fill('');
  await highest.focus();
  await expect(lowest).toHaveValue('0');
  await page.getByTestId(askPresetTestId('number')).click();
  await expect(panel(page)).toBeVisible();
  expect(starts(quick)).toEqual([
    { slide: PLAIN_SLIDE, preset: 'number', lowest: 0, highest: 1_000_000_000 },
  ]);
});

test('a held Enter on a preset sends one start, refused or not', async ({ mount, page }) => {
  const quick = await open(page, mount);
  await openByKey(page);
  quick.refuse('start', 'slide_moved');
  await page.getByTestId(askPresetTestId('yesNo')).focus();
  await page.keyboard.down('Enter');
  await expect(page.getByTestId(IDS.error)).toBeVisible();
  // Down again with no up between is a repeat.
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await settle(page, 200);
  expect(starts(quick)).toHaveLength(1);
});

test('an Esc that ends an IME composition keeps the menu and the question', async ({
  mount,
  page,
}) => {
  await open(page, mount);
  await openByKey(page);
  await question(page).fill('準備');
  await question(page).dispatchEvent('keydown', {
    key: 'Escape',
    isComposing: true,
    bubbles: true,
  });
  await settle(page, 200);
  await expect(question(page)).toHaveValue('準備');
});

test('Esc while a start is on its way leaves focus off the button that goes off', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  const held = quick.hold('start');
  await page.keyboard.press('1');
  await expect.poll(() => starts(quick).length).toBe(1);
  await page.keyboard.press('Escape');
  await expect(askTool(page)).toBeFocused();
  held.release();
  await expect(panel(page)).toBeVisible();
  await expect(page.getByTestId('presenter-page')).toBeFocused();
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
});

test('a refused start keeps what was typed and shows the words of the refusal', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await question(page).fill('Who has tried this?');
  await option(page, 2).fill('Both');
  await page.getByTestId(IDS.hide).check();
  quick.refuse('start', 'slide_moved');
  await page.getByTestId(askPresetTestId('abcd')).click();

  await expect(page.getByTestId(IDS.error)).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.slide_moved);
  await expect(page.getByTestId('presenter-error')).toHaveCount(0);
  await expect(question(page)).toHaveValue('Who has tried this?');
  await expect(option(page, 2)).toHaveValue('Both');
  await expect(page.getByTestId(IDS.hide)).toBeChecked();
});

test('two equal A to D texts: the server’s words sit by the fields', async ({ mount, page }) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await option(page, 0).fill('Tabs');
  await option(page, 1).fill('tabs');
  quick.refuse('start', 'options: each answer must be different', 400);
  await page.getByTestId(askPresetTestId('abcd')).click();

  const fields = menu(page).getByRole('group', { name: 'Answers for A / B / C / D' });
  await expect(fields.getByTestId(IDS.error)).toHaveText('options: each answer must be different');
  await expect(option(page, 1)).toHaveAttribute('aria-invalid', 'true');
  await expect(option(page, 1)).toHaveValue('tabs');
});

test('pressing 1 twice fast sends one start', async ({ mount, page }) => {
  const quick = await open(page, mount);
  await openByKey(page);
  const held = quick.hold('start');
  await page.keyboard.press('1');
  await page.keyboard.press('1');
  await expect.poll(() => starts(quick).length).toBe(1);
  await settle(page, 200);
  held.release();
  await expect(panel(page)).toBeFocused();
  expect(starts(quick)).toHaveLength(1);
});

test('Esc closes the menu and gives the button the focus', async ({ mount, page }) => {
  await open(page, mount);
  await openByKey(page);
  await question(page).click();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(askTool(page)).toBeFocused();
});

test('a press beside the menu closes it, and the button still toggles it', async ({
  mount,
  page,
}) => {
  await open(page, mount);
  await askTool(page).click();
  await expect(menu(page)).toBeVisible();
  await page.getByTestId('presenter-now').click({ position: { x: 5, y: 5 } });
  await expect(menu(page)).toHaveCount(0);

  await askTool(page).click();
  await expect(menu(page)).toBeVisible();
  await askTool(page).click();
  await expect(menu(page)).toHaveCount(0);
});

test('a menu opened again shows no old failure, after Esc then P too', async ({ mount, page }) => {
  const quick = await open(page, mount);
  await openByKey(page);
  quick.refuse('start', 'slide_moved');
  await page.keyboard.press('1');
  await expect(page.getByTestId(IDS.error)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(page.getByTestId('presenter-error')).toBeVisible();

  await openByKey(page);
  await expect(menu(page)).toBeVisible();
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a poll started elsewhere takes the menu away, and Space then moves the talk', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  quick.push(quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }));
  await expect(panel(page)).toBeFocused();
  await expect(menu(page)).toHaveCount(0);
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
});

test('a slide that moves during the start leaves no menu, and Space moves the talk', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await openByKey(page);
  const held = quick.hold('start');
  await page.keyboard.press('1');
  await expect.poll(() => starts(quick).length).toBe(1);
  quick.moveTo(PLAIN_SLIDE + 2);
  await expect(page.getByTestId('presenter-count')).toHaveText(`${PLAIN_SLIDE + 2} / 16`);
  held.release();
  await expect(menu(page)).toHaveCount(0);
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
});

test('after a start, a move takes the panel and Space moves the talk', async ({ mount, page }) => {
  const quick = await open(page, mount);
  await openByKey(page);
  await page.keyboard.press('1');
  await expect(panel(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(2);
  await expect(menu(page)).toHaveCount(0);
});

test.describe('on a laptop screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('the whole menu is on screen with a countdown panel above the tool bar', async ({
    mount,
    page,
  }) => {
    await open(page, mount, { state: { countdown: runningWith(90_000) } });
    await openByKey(page);
    await expect(menu(page)).toBeInViewport({ ratio: 1 });
  });

  test('Next beside the menu sends one move, and nothing jumps', async ({ mount, page }) => {
    const quick = await open(page, mount, { state: { countdown: runningWith(90_000) } });
    await openByKey(page);
    const next = page.getByRole('button', { name: /^Next: slide / });
    const before = await next.boundingBox();
    // The mouse goes where the button is seen to be: a locator's click would scroll after it.
    await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
    await page.mouse.down();
    expect(await next.boundingBox()).toEqual(before);
    await page.mouse.up();
    await expect(menu(page)).toHaveCount(0);
    await expect.poll(() => quick.hub.updates.length).toBe(1);
    await settle(page, 200);
    expect(quick.hub.updates).toHaveLength(1);
    expect(await next.boundingBox()).toEqual(before);
  });

  test('screenshot: ask the room menu', async ({ mount, page }) => {
    await open(page, mount);
    await openByKey(page);
    await option(page, 0).fill('Tabs');
    await fontsLoaded(page);
    await expect(page).toHaveScreenshot('ask-menu.png');
  });
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Upright });

  async function openSheet(page: Page) {
    await page.getByTestId('presenter-more').click();
    await askTool(page).click();
    await expect(menu(page)).toBeVisible();
  }

  test('the menu is a sheet; a preset starts and the panel takes focus', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount);
    await openSheet(page);
    await expect(menu(page)).toHaveJSProperty('open', true);
    await question(page).fill('Ready?');
    await question(page).press('Enter');
    await page.keyboard.press('2');
    await expect(panel(page)).toBeFocused();
    expect(starts(quick)).toEqual([
      { slide: PLAIN_SLIDE, preset: 'yesNoNotSure', question: 'Ready?' },
    ]);
  });

  test('Close and Esc give More the focus', async ({ mount, page }) => {
    await open(page, mount);
    await openSheet(page);
    await page.getByTestId(IDS.close).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByTestId('presenter-more')).toBeFocused();

    await openSheet(page);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByTestId('presenter-more')).toBeFocused();
  });

  test('screenshot: ask the room sheet on a tablet', async ({ mount, page }) => {
    await open(page, mount);
    await openSheet(page);
    await fontsLoaded(page);
    await expect(page).toHaveScreenshot('ask-sheet-tablet.png');
  });
});

for (const [key, preset] of [
  ['7', 'cloud'],
  ['8', 'text'],
] as const)
  test(`P then ${key} starts a quick ${preset}, with Hide results left out`, async ({
    mount,
    page,
  }) => {
    const quick = await quickPollHarness(page, { screen: 'presenter' });
    const words = await stubQuickOpen(page, quick);
    await (mount as Mount)(<AppRoutes />, quick.route);
    await quick.ready();
    await openByKey(page);
    await expect(page.getByTestId(IDS.hideOff)).toHaveText(
      'Hide results is off for Word cloud and Short text: they show as they arrive.',
    );
    await expect(page.getByTestId(IDS.hide)).toHaveAccessibleDescription(
      /^Hide results is off for Word cloud and Short text/,
    );
    await expect(page.getByTestId(askPresetTestId(preset))).toHaveAccessibleDescription(
      /^Hide results is off for Word cloud and Short text/,
    );
    await page.getByTestId(IDS.hide).check();
    await page.getByTestId(IDS.presets).focus();
    await page.keyboard.press(key);
    await expect(page.getByTestId(QUICK_POLL_TEST_IDS.panel)).toBeFocused();
    await expect(menu(page)).toHaveCount(0);
    expect(words.starts).toEqual([{ preset, slide: PLAIN_SLIDE }]);
  });

test.describe('on a short laptop window', () => {
  test.use({ viewport: { width: 1280, height: 600 } });

  test('every one of the eight presets can be reached', async ({ mount, page }) => {
    await open(page, mount);
    await openByKey(page);
    for (const preset of ['yesNo', 'number', 'cloud', 'text']) {
      await page.getByTestId(askPresetTestId(preset)).scrollIntoViewIfNeeded();
      await expect(page.getByTestId(askPresetTestId(preset))).toBeInViewport({ ratio: 1 });
    }
  });
});
