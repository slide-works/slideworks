import { test, expect } from '@playwright/experimental-ct-react';
import { BarHarness } from './testing/BarHarness';

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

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

test('UnsavedBar_WhenTheScreenIsWide_ShouldNotBeShown', async ({ mount, page }) => {
  await mount(<BarHarness />);

  await expect(page.getByTestId('unsaved-bar')).toBeHidden();
  expect(await page.evaluate(() => document.body.style.paddingBottom)).toBe('');
});
