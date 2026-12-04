import { test, expect } from '@playwright/experimental-ct-react';
import { guestView } from '../../test-support/fixtures/guestStates';
import { GuestFollowingHeader } from '../GuestFollowingHeader';
import { LanguageChip } from '../language/LanguageChip';
import { GUEST_TEST_IDS as IDS } from '../testIds';
import { GUEST_LAYOUT_HINT_KEY, GUEST_LAYOUT_KEY } from './guestLayout';

const view = guestView('live');
const DUO_OPEN = { width: 890, height: 626 };
const DUO_UPRIGHT = { width: 770, height: 1020 };

test.use({ hasTouch: true });

const header = (withChip = true) => (
  <GuestFollowingHeader
    view={view}
    reconnecting={false}
    languageChip={
      withChip ? (
        <LanguageChip short="ไทย" label="Read the slides in Thai" onOpen={() => {}} />
      ) : null
    }
  />
);

type Evaluator = {
  evaluate<A>(fn: (arg: A) => void, arg: A): Promise<void>;
};
const store = (page: Evaluator, entries: Record<string, string>) =>
  page.evaluate((e: Record<string, string>) => {
    for (const [k, v] of Object.entries(e)) window.localStorage.setItem(k, v);
  }, entries);

const dismissed = { [GUEST_LAYOUT_HINT_KEY]: '1' };

for (const size of [DUO_OPEN, DUO_UPRIGHT]) {
  test(`LayoutSwitch_WhenUnfoldedPhone_ShouldShowLeftOfTheLanguageChip ${size.width}x${size.height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await mount(header());
    const sw = page.getByTestId(IDS.layoutSwitch);
    await expect(sw).toBeVisible();
    await expect(page.getByTestId(IDS.layoutTwo)).toHaveAccessibleName('Two panes');
    await expect(page.getByTestId(IDS.layoutOne)).toHaveAccessibleName('One column');
    const [s, chip] = await Promise.all([
      sw.boundingBox(),
      page.getByTestId(IDS.languageChip).boundingBox(),
    ]);
    expect(s!.x + s!.width).toBeLessThanOrEqual(chip!.x);
  });
}

test('LayoutSwitch_WhenUnfoldedPhone_ShouldPressTheLayoutAutoShows', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(header());
  await expect(page.getByTestId(IDS.layoutTwo)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'false');
});

test('LayoutSwitch_WhenUpright_ShouldPressOneColumnUnderAuto', async ({ mount, page }) => {
  await page.setViewportSize(DUO_UPRIGHT);
  await mount(header());
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'true');
});

for (const size of [
  { width: 466, height: 678 },
  { width: 390, height: 844 },
]) {
  test(`LayoutSwitch_WhenCoverOrPhone_ShouldNotShow ${size.width}x${size.height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await mount(header());
    await expect(page.getByTestId(IDS.layoutSwitch)).toHaveCount(0);
    await expect(page.getByTestId(IDS.layoutHint)).toHaveCount(0);
  });
}

test.describe('laptop', () => {
  test.use({ hasTouch: false });
  test('LayoutSwitch_WhenLaptop_ShouldNotShow', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mount(header());
    await expect(page.getByTestId(IDS.layoutSwitch)).toHaveCount(0);
  });
});

test('LayoutSwitch_WhenOneColumnPicked_ShouldKeepItAfterReload', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await store(page, { ...dismissed, [GUEST_LAYOUT_KEY]: 'one' });
  await mount(header());
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(IDS.layoutTwo)).toHaveAttribute('aria-pressed', 'false');
});

test('LayoutSwitch_WhenPicked_ShouldStoreThePick', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await store(page, dismissed);
  await mount(header());
  await page.getByTestId(IDS.layoutOne).click();
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate((k) => window.localStorage.getItem(k), GUEST_LAYOUT_KEY)).toBe('one');
});

test('LayoutSwitch_WhenStorageThrows_ShouldStillSwitchForThisVisit', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    Storage.prototype.getItem = fail;
    Storage.prototype.setItem = fail;
  });
  await mount(header());
  await expect(page.getByTestId(IDS.layoutTwo)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId(IDS.layoutOne).click();
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(IDS.layoutTwo)).toHaveAttribute('aria-pressed', 'false');
});

test('LayoutSwitch_WhenNoLanguageChip_ShouldSitLeftOfTheLiveChip', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(header(false));
  await expect(page.getByTestId(IDS.languageChip)).toHaveCount(0);
  const [s, live] = await Promise.all([
    page.getByTestId(IDS.layoutSwitch).boundingBox(),
    page.getByTestId(IDS.chip).boundingBox(),
  ]);
  expect(s!.x + s!.width).toBeLessThanOrEqual(live!.x);
});

test('LayoutSwitch_WhenKeyboard_ShouldReachBothButtonsAndPickWithEnter', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await store(page, dismissed);
  await mount(header());
  await page.keyboard.press('Tab');
  await expect(page.getByTestId(IDS.layoutTwo)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId(IDS.layoutOne)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'true');
});

test('LayoutHint_WhenFirstUnfolded_ShouldShowOnce', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(header());
  const hint = page.getByTestId(IDS.layoutHint);
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Two panes or one column');
  await expect(hint).toContainText(
    "Pick how the talk looks when your phone is open. We'll remember it.",
  );
  await expect(page.getByTestId(IDS.layoutHintOk)).toHaveText('Got it');
});

test('LayoutHint_WhenGotIt_ShouldNotShowAgain', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  const component = await mount(header());
  await page.getByTestId(IDS.layoutHintOk).click();
  await expect(page.getByTestId(IDS.layoutHint)).toHaveCount(0);
  expect(await page.evaluate((k) => window.localStorage.getItem(k), GUEST_LAYOUT_HINT_KEY)).toBe(
    '1',
  );
  await component.unmount();
  await mount(header());
  await expect(page.getByTestId(IDS.layoutSwitch)).toBeVisible();
  await expect(page.getByTestId(IDS.layoutHint)).toHaveCount(0);
});

test('LayoutHint_WhenGotItByKeyboard_ShouldMoveFocusToThePressedButton', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(header());
  await page.getByTestId(IDS.layoutHintOk).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.layoutHint)).toHaveCount(0);
  await expect(page.getByTestId(IDS.layoutTwo)).toBeFocused();
});

test('LayoutHint_WhenSwitchTapped_ShouldClose', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(header());
  await expect(page.getByTestId(IDS.layoutHint)).toBeVisible();
  await page.getByTestId(IDS.layoutOne).click();
  await expect(page.getByTestId(IDS.layoutHint)).toHaveCount(0);
  await expect(page.getByTestId(IDS.layoutOne)).toHaveAttribute('aria-pressed', 'true');
});

test('LayoutHint_WhenTapOutside_ShouldClose', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(header());
  await expect(page.getByTestId(IDS.layoutHint)).toBeVisible();
  await page.mouse.click(20, 400);
  await expect(page.getByTestId(IDS.layoutHint)).toHaveCount(0);
});

test('screenshot: layout switch hint Duo open', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(
    <div className="min-h-screen bg-(--sw-night-bg,#0b1020) p-4 text-white">{header()}</div>,
  );
  await expect(page.getByTestId(IDS.layoutHint)).toBeVisible();
  await expect(page).toHaveScreenshot('layout-switch-hint-duo-open.png');
});
