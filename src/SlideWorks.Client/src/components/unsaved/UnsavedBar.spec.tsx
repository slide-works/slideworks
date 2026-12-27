import { test, expect } from '@playwright/experimental-ct-react';
import { SIDEWAYS } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { BarHarness } from './testing/BarHarness';
import { ShellBarHarness } from './testing/ShellBarHarness';

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test('UnsavedBar_OnAPhone_ShouldStayInViewAndNotCoverTheLastField', async ({ mount, page }) => {
    await mount(<BarHarness />);
    const bar = page.getByTestId('unsaved-bar');
    await expect(bar).toHaveRole('status');
    await expect(bar).toContainText('Unsaved changes');
    await expect(bar.getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 });

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    await expect(bar).toBeInViewport({ ratio: 1 });
    const field = (await page.getByLabel('Field 30').boundingBox())!;
    expect(field.y + field.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);

    // A field the keyboard moves to comes into view above the bar.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByLabel('Field 25').focus();
    const focused = (await page.getByLabel('Field 25').boundingBox())!;
    expect(focused.y + focused.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
  });

  test('UnsavedBar_WhenItComesUpOnTheFieldInUse_ShouldMoveItClear', async ({ mount, page }) => {
    const component = await mount(<BarHarness show={false} />);
    // A field at the very foot of the screen, where the bar comes up.
    const field = page.getByLabel('Field 25');
    await field.evaluate((element) => {
      element.scrollIntoView({ block: 'end' });
      (element as HTMLElement).focus({ preventScroll: true });
    });

    await component.update(<BarHarness />);

    await expect(async () => {
      const { y, height } = (await field.boundingBox())!;
      const bar = (await page.getByTestId('unsaved-bar').boundingBox())!;
      expect(y + height).toBeLessThanOrEqual(bar.y + 0.5);
    }).toPass();
    await expect(field).toBeInViewport({ ratio: 1 });
  });

  test('UnsavedBar_WhenTheToneIsBad_ShouldBeAnAlert', async ({ mount, page }) => {
    await mount(<BarHarness tone="bad" />);

    await expect(page.getByTestId('unsaved-bar')).toHaveRole('alert');
  });

  test('UnsavedBar_WhenItGoes_ShouldTakeItsRoomWithIt', async ({ mount, page }) => {
    const component = await mount(<BarHarness />);
    await expect.poll(() => page.evaluate(() => document.body.style.paddingBottom)).not.toBe('');

    await component.update(<BarHarness show={false} />);

    await expect(page.getByTestId('unsaved-bar')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.paddingBottom)).toBe('');
  });
});

test.describe('on a phone held sideways', () => {
  test.use(SIDEWAYS);

  test('UnsavedBar_WhenTheUserMenuIsOpen_ShouldNotCoverSignOut', async ({ mount, page }) => {
    await stubApi(page, { '/api/signin/options': { json: { proxy: false, signOutUrl: null } } });
    await mount(<ShellBarHarness />);
    // What a tap in the middle of the element would land on is the element or something inside it.
    const onTop = (testId: string) =>
      page.getByTestId(testId).evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
    await expect(page.getByTestId('unsaved-bar')).toBeVisible();
    expect(await onTop('unsaved-bar')).toBe(true);

    await page.getByTestId('user-menu-button').click();
    const signOut = page.getByTestId('user-menu-signout');
    await signOut.scrollIntoViewIfNeeded();

    // The menu does reach under the bar here, so this is about which is on top.
    const bar = (await page.getByTestId('unsaved-bar').boundingBox())!;
    const item = (await signOut.boundingBox())!;
    expect(item.y + item.height).toBeGreaterThan(bar.y);
    expect(await onTop('user-menu-signout')).toBe(true);
  });
});

test('UnsavedBar_WhenTheScreenIsWide_ShouldNotBeShown', async ({ mount, page }) => {
  await mount(<BarHarness />);

  await expect(page.getByTestId('unsaved-bar')).toBeHidden();
  expect(await page.evaluate(() => document.body.style.paddingBottom)).toBe('');
});
