import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { sharing } from '../test-support/fixtures/screens';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectDialogFits,
  expectTouchSize,
  fontsLoaded,
} from '../test-support/phone';
import { SharingDialogHarness } from '../test-support/SharingDialogHarness';
import { EmailChips } from './sharing/EmailChips';

const deckId = '7Kq2xYp9LmQa';

async function openDialog(
  page: Page,
  mount: (component: React.JSX.Element) => Promise<unknown>,
  put = { status: 200, json: {} as unknown },
) {
  await page.route(`**/api/decks/${deckId}/sharing`, (route) =>
    route.fulfill(route.request().method() === 'PUT' ? put : { json: sharing }),
  );
  await mount(<SharingDialogHarness deckId={deckId} />);
  await page.getByTestId('open-sharing').click();
  await expect(page.getByTestId('sharing-person')).toHaveCount(2);
  await fontsLoaded(page);
  return page.getByTestId('sharing-dialog');
}

// Nothing is drawn over it: the pinned foot does not hide it.
async function expectUncovered(locator: Locator) {
  await expect(locator).toBeInViewport({ ratio: 1 });
  expect(
    await locator.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return [top + 1, bottom - 1].every((y) =>
        el.contains(document.elementFromPoint((left + right) / 2, y)),
      );
    }),
  ).toBe(true);
}

for (const [name, phone] of [
  ['360x740', PHONE],
  ['320x568', SMALL_PHONE],
  ['740x360', SIDEWAYS],
] as const) {
  test.describe(name, () => {
    test.use(phone);

    test(`SharingDialog_WithTwoPeopleOnAPhone_ShouldShowSaveWithoutScrolling ${name}`, async ({
      mount,
      page,
    }) => {
      const dialog = await openDialog(page, mount);

      await expectDialogFits(dialog, dialog.getByTestId('sharing-save'));
      await expectUncovered(dialog.getByTestId('sharing-save'));
      await expectUncovered(dialog.getByTestId('sharing-cancel'));
      await expectTouchSize(dialog.getByTestId('sharing-save'));
      // The people scroll with the dialog: no box of their own.
      expect(
        await dialog.evaluate(
          (root) =>
            [...root.querySelectorAll('*')].filter((el) =>
              /auto|scroll/.test(getComputedStyle(el).overflowY),
            ).length,
        ),
      ).toBe(0);
    });

    test(`SharingDialog_WhenTheServerRefuses_ShouldShowTheReasonByTheButtons ${name}`, async ({
      mount,
      page,
    }) => {
      const error = 'You can share with 10 new people an hour. Try again at 2026-11-23 15:42 UTC.';
      const dialog = await openDialog(page, mount, { status: 429, json: { error } });

      await dialog.getByTestId('sharing-save').click();

      await expectUncovered(dialog.getByTestId('sharing-limit-message'));
      await expectUncovered(dialog.getByTestId('sharing-save'));
      await expect(dialog.getByTestId('sharing-save')).toBeFocused();
    });
  });
}

test.describe('phone', () => {
  test.use(PHONE);

  test('SharingDialog_WhenTheLevelIsRefused_ShouldShowTheReasonByTheButtons', async ({
    mount,
    page,
  }) => {
    const dialog = await openDialog(page, mount, {
      status: 400,
      json: { error: 'level: only the owner can change this' },
    });

    await dialog.getByTestId('sharing-save').click();

    await expectUncovered(dialog.getByTestId('sharing-error'));
    await expect(dialog.getByTestId('sharing-error')).toHaveText('Only the owner can change this');
    const reason = (await dialog.getByTestId('sharing-error').boundingBox())!;
    const save = (await dialog.getByTestId('sharing-save').boundingBox())!;
    expect(save.y - (reason.y + reason.height)).toBeLessThan(40);
  });
});

test.describe('sideways', () => {
  test.use(SIDEWAYS);

  test('SharingDialog_WhenThePeopleAreRefused_ShouldShowTheReasonAboveThePinnedButtons', async ({
    mount,
    page,
  }) => {
    const dialog = await openDialog(page, mount, {
      status: 400,
      json: { error: 'people: "x@y.z" is not an email address' },
    });

    await dialog.getByTestId('sharing-save').click();

    await expect(dialog.getByTestId('sharing-email-input')).toBeFocused();
    await expectUncovered(dialog.getByTestId('sharing-email-input'));
    await expectUncovered(dialog.getByTestId('sharing-error'));
  });
});

test.describe('chips', () => {
  test.use(SMALL_PHONE);

  test('EmailChips_OnASmallPhone_ShouldGiveRemoveATouchSizeAndWrap', async ({ mount, page }) => {
    await mount(
      <EmailChips
        emails={[
          'sam@team.example',
          'firstname.a-very-long-family-name@department.team.example',
          'jo@team.example',
        ]}
        pending=""
        error={null}
        onPending={() => {}}
        onChange={() => {}}
      />,
    );
    const chips = page.getByTestId('sharing-chip');
    await expect(chips).toHaveCount(3);

    for (const chip of await chips.all()) {
      await expectTouchSize(chip.getByTestId('sharing-chip-remove'));
      const outer = (await chip.boundingBox())!;
      const remove = (await chip.getByTestId('sharing-chip-remove').boundingBox())!;
      expect(outer.x).toBeGreaterThanOrEqual(0);
      expect(remove.x + remove.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
      expect(outer.x + outer.width).toBeLessThanOrEqual(320);
    }
  });
});

test.describe('large text', () => {
  test.use(SMALL_PHONE);

  test('SharingDialog_WhenTheTextIsTwiceAsLarge_ShouldKeepSaveInReachUnderARefusal', async ({
    mount,
    page,
  }) => {
    const error = 'You can share with 10 new people an hour. Try again at 2026-11-23 15:42 UTC.';
    const dialog = await openDialog(page, mount, { status: 429, json: { error } });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });

    await dialog.getByTestId('sharing-save').click();

    // Focus lands on Save and brings it into view, with the reason above it and part of the form above that.
    await expect(dialog.getByTestId('sharing-save')).toBeFocused();
    await expectUncovered(dialog.getByTestId('sharing-save'));
    const foot = (await dialog.getByTestId('sharing-limit-error').boundingBox())!;
    const frame = (await dialog.boundingBox())!;
    expect(foot.y - frame.y).toBeGreaterThan(60);
  });
});
