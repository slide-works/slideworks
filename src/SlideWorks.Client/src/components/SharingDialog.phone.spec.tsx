import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { sharing, sharingWithTeams } from '../test-support/fixtures/screens';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectDialogFits,
  expectTouchSize,
  fontsLoaded,
} from '../test-support/phone';
import { expectShareRowsWhole } from '../test-support/shareRows';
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

// The pinned foot's top edge: what is below it is out of sight.
async function expectAboveFoot(dialog: Locator, locator: Locator) {
  const foot = (await dialog.locator('footer').boundingBox())!;
  const box = (await locator.boundingBox())!;
  const frame = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(frame.y - 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(foot.y + 0.5);
}

// Scrolls the dialog so the element ends `gap` px above the foot, or under it when `gap` is negative.
const placeAboveFoot = (dialog: Locator, testId: string, gap: number) =>
  dialog.evaluate(
    (root, [id, space]) => {
      const element = root.querySelector(`[data-testid="${id}"]`)!;
      const foot = root.querySelector('footer')!;
      root.scrollTop +=
        element.getBoundingClientRect().bottom - (foot.getBoundingClientRect().top - Number(space));
    },
    [testId, gap] as const,
  );

for (const [name, phone] of [
  ['320x568', SMALL_PHONE],
  ['740x360', SIDEWAYS],
] as const) {
  test.describe(`${name} and a partial email`, () => {
    test.use(phone);

    test(`SharingDialog_WhenSaveIsRefusedForAPartialEmail_ShouldShowTheFieldAndHint ${name}`, async ({
      mount,
      page,
    }) => {
      const dialog = await openDialog(page, mount);
      const input = dialog.getByTestId('sharing-email-input');
      const hint = dialog.getByTestId('sharing-email-hint');
      await input.fill('sam');
      // As the reviewer found it: the dialog at its top, and sideways with the field itself under the foot.
      if (name === '320x568') await dialog.evaluate((root) => (root.scrollTop = 0));
      else await placeAboveFoot(dialog, 'sharing-email-input', -40);

      await dialog.getByTestId('sharing-save').click();

      await expect(input).toBeFocused();
      await expectAboveFoot(dialog, input);
      await expectAboveFoot(dialog, hint);
    });
  });
}

for (const [name, size] of [
  ['320x568', SMALL_PHONE],
  ['360x740', PHONE],
  ['740x360', SIDEWAYS],
  ['1280x800 touch', { hasTouch: true, viewport: { width: 1280, height: 800 } }],
] as const) {
  test.describe(`${name} with the keyboard`, () => {
    test.use(size);

    test(`SharingDialog_WhenTabbedThrough_ShouldKeepEveryStopClearOfTheFoot ${name}`, async ({
      mount,
      page,
    }) => {
      const dialog = await openDialog(page, mount);
      const covered: string[] = [];
      for (let stop = 0; stop < 12; stop++) {
        await page.keyboard.press('Tab');
        const hidden = await dialog.evaluate((root) => {
          const focused = document.activeElement!;
          const foot = root.querySelector('footer')!;
          if (foot.contains(focused)) return null;
          const under =
            focused.getBoundingClientRect().bottom > foot.getBoundingClientRect().top + 0.5;
          return under ? (focused.getAttribute('data-testid') ?? focused.outerHTML) : null;
        });
        if (hidden !== null) covered.push(hidden);
      }
      expect(covered).toEqual([]);
    });
  });
}

test.describe('a list refusal with the field just above the foot', () => {
  test.use(SIDEWAYS);

  test('SharingDialog_WhenThePeopleAreRefusedFromLowDown_ShouldBringTheReasonIntoView', async ({
    mount,
    page,
  }) => {
    const dialog = await openDialog(page, mount, {
      status: 400,
      json: { error: 'people: "x@y.z" is not an email address' },
    });
    await placeAboveFoot(dialog, 'sharing-email-input', 2);

    await dialog.getByTestId('sharing-save').click();

    await expect(dialog.getByTestId('sharing-email-input')).toBeFocused();
    await expectAboveFoot(dialog, dialog.getByTestId('sharing-error'));
  });
});

test.describe('after a refusal', () => {
  test.use(PHONE);

  for (const [name, status, testId] of [
    ['the limit', 429, 'sharing-limit-error'],
    ['the level', 400, 'sharing-error'],
  ] as const) {
    test(`SharingDialog_WhenTheFormChangesAfter_ShouldClearTheRefusalOf ${name}`, async ({
      mount,
      page,
    }) => {
      const dialog = await openDialog(page, mount, {
        status,
        json: { error: 'level: only the owner can change this' },
      });
      await dialog.getByTestId('sharing-save').click();
      await expect(dialog.getByTestId(testId)).toBeVisible();

      await dialog.getByTestId('sharing-email-input').fill('s');

      await expect(dialog.getByTestId(testId)).toHaveCount(0);

      await dialog.getByTestId('sharing-email-input').fill('');
      await dialog.getByTestId('sharing-save').click();
      await expect(dialog.getByTestId(testId)).toBeVisible();

      await dialog.getByRole('radio', { checked: false }).first().check();

      await expect(dialog.getByTestId(testId)).toHaveCount(0);
    });
  }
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

const LONG = 'Quarterlyplatformreliabilityandcapacityreviewforeveryone';
const EMAIL = 'maximiliane.vanderbergen-oyelaran@platform-engineering.example-organisation.test';
const crowded = {
  ...sharingWithTeams,
  people: [{ ...sharingWithTeams.people[0], name: LONG, email: EMAIL, avatar: null }],
  teams: sharingWithTeams.teams.map((team) => ({ ...team, name: LONG })),
};

for (const [name, phone] of [
  ['360x740', PHONE],
  ['320x568', SMALL_PHONE],
] as const) {
  test.describe(`${name} with large text and long names`, () => {
    test.use(phone);

    test(`SharingDialog_WhenTheTextIsTwiceAsLarge_ShouldShowWholeRows ${name}`, async ({
      mount,
      page,
    }) => {
      await page.route(`**/api/decks/${deckId}/sharing`, (route) =>
        route.fulfill({ json: crowded }),
      );
      await mount(<SharingDialogHarness deckId={deckId} />);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await page.getByTestId('open-sharing').click();
      const dialog = page.getByTestId('sharing-dialog');
      await expect(dialog.getByTestId('sharing-person')).toHaveCount(1);
      await fontsLoaded(page);

      await expectDialogFits(dialog, dialog.getByTestId('sharing-save'));
      await expectShareRowsWhole(dialog);
    });
  });
}
