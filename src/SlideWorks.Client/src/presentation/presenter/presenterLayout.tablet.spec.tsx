import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { expectNoSidewaysScroll, fontsLoaded } from '../../test-support/phone';
import { PresenterTabletProbe } from '../../test-support/PresenterTabletProbe';
import { PHONE_SIZES, TABLET_SIZES } from '../../test-support/tabletSizes';

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('UsePresenterTablet_WhenOnEachTabletAndFoldSize_ShouldSayWhichWayUp', async ({
    mount,
    page,
  }) => {
    await mount(<PresenterTabletProbe />);
    const tablet = page.getByLabel('Tablet');
    for (const [name, size] of Object.entries(TABLET_SIZES)) {
      await page.setViewportSize(size);
      await expect(tablet, name).toHaveText(size.width > size.height ? 'sideways' : 'upright');
    }
  });

  test('UsePresenterTablet_WhenOnAPhoneOrWithAMouse_ShouldBeNull', async ({ mount, page }) => {
    // From a tablet's size, so every phone size is a change to see.
    await page.setViewportSize(TABLET_SIZES.ipad11Upright);
    await mount(<PresenterTabletProbe />);
    const tablet = page.getByLabel('Tablet');
    for (const [name, size] of Object.entries(PHONE_SIZES)) {
      await expect(tablet, name).toHaveText('upright');
      await page.setViewportSize(size);
      await expect(tablet, name).toHaveText('null');
      await page.setViewportSize(TABLET_SIZES.ipad11Upright);
    }
  });

  test('UsePresenterTablet_WhenTheScreenTurns_ShouldFollow', async ({ mount, page }) => {
    await page.setViewportSize(TABLET_SIZES.ipad11Upright);
    await mount(<PresenterTabletProbe />);
    const tablet = page.getByLabel('Tablet');
    await expect(tablet).toHaveText('upright');
    await page.setViewportSize(TABLET_SIZES.ipad11Sideways);
    await expect(tablet).toHaveText('sideways');
    await page.setViewportSize(PHONE_SIZES.fold8Cover);
    await expect(tablet).toHaveText('null');
    await page.setViewportSize(TABLET_SIZES.fold8Upright);
    await expect(tablet).toHaveText('upright');
  });

  test('Window_WhenOnATablet_ShouldHaveNextOnceAndEveryControlInTheBarsOrMore', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(TABLET_SIZES.ipad11Upright);
    const { hub } = await openPresenterWindow(page, { longNotes: true, live: true });
    await mount(<AppRoutes />, presenterWindowRoute);
    await expect(page.getByTestId('live-chip-count')).toHaveText('7 joined');
    await fontsLoaded(page);

    const once = async (ids: string[]) => {
      for (const id of ids) await expect(page.getByTestId(id), id).toHaveCount(1);
    };
    const bars = [
      'presenter-position',
      'presenter-timer',
      'presenter-time-left',
      'presenter-timer-pause',
      'live-chip-code',
      'presenter-more',
      'presenter-tool-overview',
      'presenter-tool-skip',
      'presenter-tool-black',
      'presenter-tool-questions',
      'presenter-previous',
      'presenter-next-button',
    ];
    await once([...bars, 'presenter-count']);
    await expect(page.getByTestId('presenter-position')).toHaveText('8 / 16');
    await expect(page.getByTestId('presenter-tool-notes')).toHaveCount(0);
    await expect(page.getByTestId('presenter-tool-phone')).toHaveCount(0);
    // No audience window was ever here, so nothing says one is missing.
    await expect(page.getByTestId('presenter-audience-closed')).toHaveCount(0);

    // One row each, on screen, at every tablet size; the page itself never scrolls.
    for (const [name, size] of Object.entries(TABLET_SIZES)) {
      await page.setViewportSize(size);
      expect((await box(page, 'presenter-top-bar')).height, name).toBeLessThanOrEqual(56);
      const tools = await box(page, 'presenter-tool-overview');
      for (const id of bars) {
        const control = await box(page, id);
        expect(control.x, `${name} ${id}`).toBeGreaterThanOrEqual(0);
        expect(control.x + control.width, `${name} ${id}`).toBeLessThanOrEqual(size.width);
        expect(control.y + control.height, `${name} ${id}`).toBeLessThanOrEqual(size.height);
      }
      expect((await box(page, 'presenter-next-button')).y, name).toBe(tools.y);
      await expectNoSidewaysScroll(page);
      expect(await page.evaluate(() => document.documentElement.scrollHeight), name).toBe(
        size.height,
      );
    }
    await page.setViewportSize(TABLET_SIZES.ipad11Upright);

    const panel = page.getByTestId('presenter-more-panel');
    const more = page.getByTestId('presenter-more');
    await more.tap();
    await expect(panel).toBeVisible();
    await once([
      ...bars,
      'live-chip-join-bar',
      'captions-live-chip-toggle',
      'live-chip-end',
      'presenter-tool-notes',
      'presenter-tool-phone',
      'presenter-more-audience',
      'talk-length',
      'presenter-timer-reset',
      'presenter-clock',
      'presenter-chip',
      'presenter-no-audience',
    ]);
    await page.getByTestId('presenter-tool-notes').tap();
    await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
    await page.getByTestId('presenter-tool-notes').tap();
    await expect(page.getByTestId('presenter-notes')).toBeVisible();

    // A tap beside the panel, over Next, closes it and does not move the talk.
    const next = await box(page, 'presenter-next-button');
    const at = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
    const sheet = (await panel.boundingBox())!;
    expect(sheet.y + sheet.height).toBeLessThan(at.y);
    await page.touchscreen.tap(at.x, at.y);
    await expect(panel).toHaveCount(0);
    await expect(more).toBeFocused();
    expect(hub.updates).toHaveLength(0);
    // The same place now moves it.
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => hub.updates.length).toBe(1);

    await more.tap();
    await page.getByTestId('presenter-tool-phone').tap();
    await expect(panel).toHaveCount(0);
    await expect(page.getByTestId('phone-connect')).toBeVisible();
    await page.getByTestId('phone-connect-close').tap();
    await expect(page.getByTestId('phone-connect')).toHaveCount(0);
    await expect(more).toBeFocused();

    await more.tap();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(more).toBeFocused();
  });
});

test.describe('with a mouse', () => {
  test('UsePresenterTablet_WhenOnAPhoneOrWithAMouse_ShouldBeNull', async ({ mount, page }) => {
    await mount(<PresenterTabletProbe />);
    const tablet = page.getByLabel('Tablet');
    for (const [name, size] of Object.entries(TABLET_SIZES)) {
      await page.setViewportSize(size);
      await expect(tablet, name).toHaveText('null');
    }
  });
});
