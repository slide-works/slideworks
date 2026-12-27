import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { me } from '../../test-support/fixtures/screens';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
} from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';

const own: PlaybookEditorView = {
  ...playbookEditor,
  canEdit: true,
  isOwner: true,
  source: 'yours',
  through: null,
  shared: { people: 0, teams: 0 },
  owner: null,
  visibility: 'private',
};
const route = { hooksConfig: { route: `/playbooks/${own.id}` } };

// The whole app, so that the sticky header takes its room from the screen too.
async function stub(page: Page) {
  await stubApi(page, { '/api/me': { json: me } });
  await stubPlaybooksApi(page, {
    get: { json: own },
    save: { json: { ...own, purpose: 'Changed', revision: own.revision + 1 } },
  });
}

const box = async (locator: Locator) => (await locator.boundingBox())!;

// What is between the app's header and the bar can be seen.
async function expectClear(page: Page, top: number, bottom: number) {
  const header = await box(page.locator('[data-app-header]'));
  const bar = await box(page.getByTestId('unsaved-bar'));
  expect(top, 'under the header').toBeGreaterThanOrEqual(header.y + header.height - 0.5);
  expect(bottom, 'under the bar').toBeLessThanOrEqual(bar.y + 0.5);
}

async function expectFieldClear(page: Page, field: Locator) {
  const { y, height } = await box(field);
  await expectClear(page, y, y + height);
}

// The line the caret is on when it is at the end of the text.
async function expectCaretAtEndClear(page: Page, prompt: Locator) {
  const line = await prompt.evaluate((element: HTMLTextAreaElement) => {
    const style = getComputedStyle(element);
    const bottom =
      element.getBoundingClientRect().top +
      element.clientTop +
      element.scrollHeight -
      parseFloat(style.paddingBottom) -
      element.scrollTop;
    // The caret is as high as the letters, centred in its line.
    const spare = (parseFloat(style.lineHeight) - parseFloat(style.fontSize)) / 2;
    return { top: bottom - parseFloat(style.lineHeight) + spare, bottom: bottom - spare };
  });
  await expectClear(page, line.top, line.bottom);
}

const SIZES = [
  { name: '360×740', use: PHONE },
  { name: '320×568', use: SMALL_PHONE },
  { name: '740×360', use: SIDEWAYS },
];

for (const size of SIZES) {
  test.describe(`PlaybookEditor at ${size.name}`, () => {
    test.use(size.use);

    test('PlaybookEditor_OnAPhone_ShouldKeepSaveInViewWhileThereAreChanges', async ({
      mount,
      page,
    }) => {
      await stub(page);
      await mount(<AppRoutes />, route);
      await fontsLoaded(page);
      const bar = page.getByTestId('unsaved-bar');
      const save = bar.getByRole('button', { name: 'Save' });
      await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toBeVisible();
      await expect(bar).toHaveCount(0);
      await expectTouchSize(page.getByRole('link', { name: '← Playbooks' }));

      // The first letter brings the bar, over a field that was at the foot of the screen.
      const purpose = page.getByLabel('What it is for');
      await purpose.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      await purpose.evaluate((element) => (element as HTMLElement).focus({ preventScroll: true }));
      await purpose.press('End');
      await page.keyboard.type('!');
      await expect(bar).toContainText('Unsaved changes');
      // The page moves once the bar is there.
      await expect(() => expectFieldClear(page, purpose)).toPass();

      await expect(save).toBeInViewport({ ratio: 1 });
      await expectTouchSize(save);
      await expectNoSidewaysScroll(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(save).toBeInViewport({ ratio: 1 });
      // The last thing on the page scrolls clear of the bar.
      const last = await box(page.getByTestId('playbook-about-card'));
      expect(last.y + last.height).toBeLessThanOrEqual((await box(bar)).y + 0.5);

      // A field the keyboard moves to is in view, from either end of the page.
      const name = page.getByLabel('Name', { exact: true });
      await name.focus();
      await expectFieldClear(page, name);
      await page.keyboard.press('Tab');
      await expectFieldClear(page, page.getByLabel('Short name'));

      await save.click();
      await expect(bar).toHaveCount(0);
    });

    test('OwnText_WhenTypedAtTheFootOfTheScreen_ShouldKeepTheCaretInView', async ({
      mount,
      page,
    }) => {
      await stub(page);
      await mount(<AppRoutes />, route);
      await fontsLoaded(page);
      const prompt = page.getByTestId(PLAYBOOKS_TEST_IDS.prompt);
      await prompt.fill('One');
      await prompt.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      await prompt.focus();
      await prompt.press('Control+End');
      for (let line = 0; line < 30; line += 1) {
        await page.keyboard.press('Enter');
        await page.keyboard.type('a');
        await expectCaretAtEndClear(page, prompt);
      }
    });
  });
}

test.describe('PlaybookEditor own text', () => {
  test.use(PHONE);

  test('OwnText_WhenThePromptIsLong_ShouldGrowWithIt', async ({ mount, page }) => {
    await stub(page);
    await mount(<AppRoutes />, route);
    await fontsLoaded(page);
    const prompt = page.getByTestId(PLAYBOOKS_TEST_IDS.prompt);
    const height = async () => (await box(prompt)).height;
    const scrolls = () =>
      prompt.evaluate((element) => element.scrollHeight > element.clientHeight + 1);

    await prompt.fill('One line');
    expect(await height()).toBeCloseTo(192, 0);

    await prompt.fill(Array.from({ length: 18 }, (_, i) => `Step ${i + 1}`).join('\n'));
    expect(await height()).toBeGreaterThan(300);
    expect(await height()).toBeLessThan(0.7 * 740);
    expect(await scrolls()).toBe(false);
    // A last line that is still empty has its room too.
    const before = await height();
    await prompt.press('Control+End');
    await prompt.press('Enter');
    expect(await height()).toBeGreaterThan(before);
    expect(await scrolls()).toBe(false);

    // One long word wraps in the box and in the copy that sizes it.
    await prompt.fill('x'.repeat(300));
    expect(await height()).toBeGreaterThan(192);
    expect(await scrolls()).toBe(false);
    await expectNoSidewaysScroll(page);

    await prompt.fill('Step\n'.repeat(80));
    expect(await height()).toBeCloseTo(0.7 * 740, 0);
    expect(await scrolls()).toBe(true);
  });
});

test.describe('PlaybookEditor long own text', () => {
  test.use(SIDEWAYS);

  test('OwnText_WhenTheFirstChangeBringsTheBar_ShouldKeepTheCaretClear', async ({
    mount,
    page,
  }) => {
    await stubApi(page, { '/api/me': { json: me } });
    await stubPlaybooksApi(page, { get: { json: { ...own, prompt: 'Step\n'.repeat(40) } } });
    await mount(<AppRoutes />, route);
    await fontsLoaded(page);
    const prompt = page.getByTestId(PLAYBOOKS_TEST_IDS.prompt);
    // The end of a box that is taller than what can be seen, at the very foot of the screen.
    await prompt.evaluate((element: HTMLTextAreaElement) => {
      element.focus({ preventScroll: true });
      element.setSelectionRange(element.value.length, element.value.length);
      element.scrollTop = element.scrollHeight;
      element.scrollIntoView({ block: 'end' });
      window.scrollBy(0, -parseFloat(document.documentElement.style.scrollPaddingBottom || '0'));
    });
    await expect(page.getByTestId('unsaved-bar')).toHaveCount(0);
    await page.keyboard.type('a');
    await expect(page.getByTestId('unsaved-bar')).toBeVisible();
    await expect(() => expectCaretAtEndClear(page, prompt)).toPass();
  });
});

test('PlaybookEditor_WhenATabletTurnsWhileTyping_ShouldKeepTheTextAndTheFocus', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await stub(page);
  await mount(<AppRoutes />, route);
  const bar = page.getByTestId('unsaved-bar');
  const purpose = page.getByLabel('What it is for');
  await purpose.fill('Half a ');
  await expect(bar).toBeVisible();

  await page.setViewportSize({ width: 1180, height: 820 });
  await expect(bar).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.body.style.paddingBottom)).toBe('');
  await expect(purpose).toBeFocused();
  await page.keyboard.type('sentence');

  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(bar).toBeVisible();
  await expect(purpose).toBeFocused();
  await expect(purpose).toHaveValue('Half a sentence');
  await expectFieldClear(page, purpose);
});
