import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright/test';
import { templates, templateSharing } from '../test-support/fixtures/templates';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectDialogFits,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
} from '../test-support/phone';
import { stubTemplatesApi } from '../test-support/stubTemplatesApi';
import { NewTemplateDialog } from './NewTemplateDialog';
import { TemplateShareDialogHarness } from './testing/TemplateShareDialogHarness';
import { TEMPLATES_TEST_IDS } from './testIds';

// The templates' dialogs on a phone: their buttons stay on screen, with a refusal by them.
const REFUSAL = 'You already have twenty templates. Delete one you no longer use, then try again.';
const EMAIL = 'maximiliane.vanderbergen-oyelaran@platform-engineering.example-organisation.test';
const refused = { status: 400, json: { error: 'refused', message: REFUSAL } };
const id = templateSharing.link.split('/t/')[1];
const route = { hooksConfig: { route: '/templates' } };

const SIZES = [
  ['360x740', PHONE],
  ['320x568', SMALL_PHONE],
  ['740x360', SIDEWAYS],
] as const;

async function expectButtons(dialog: Locator, buttons: Locator[]) {
  for (const button of buttons) {
    await expectDialogFits(dialog, button);
    await expectUncovered(button);
    await expectTouchSize(button);
  }
}

for (const [size, phone] of SIZES) {
  test.describe(size, () => {
    test.use(phone);

    test(`NewTemplate_WhenItOpens_ShouldShowCreate ${size}`, async ({ mount, page }) => {
      await mount(<NewTemplateDialog builtIn={templates.builtIn} onClose={() => {}} />, route);
      const dialog = page.getByTestId(TEMPLATES_TEST_IDS.newDialog);
      await fontsLoaded(page);

      await expectButtons(dialog, [
        dialog.getByTestId(TEMPLATES_TEST_IDS.newCreate),
        dialog.getByRole('button', { name: 'Cancel' }),
      ]);
    });

    test(`NewTemplate_WhenTheServerRefuses_ShouldShowTheReasonByTheButtons ${size}`, async ({
      mount,
      page,
    }) => {
      await stubTemplatesApi(page, { create: refused });
      await mount(<NewTemplateDialog builtIn={templates.builtIn} onClose={() => {}} />, route);
      const dialog = page.getByTestId(TEMPLATES_TEST_IDS.newDialog);
      const create = dialog.getByTestId(TEMPLATES_TEST_IDS.newCreate);
      await dialog.getByLabel('Name').fill('Quarterly review');
      await fontsLoaded(page);

      await create.click();

      const reason = dialog.getByRole('alert');
      await expect(reason).toHaveText(REFUSAL);
      await expectUncovered(reason);
      await expect(dialog.locator('footer').getByRole('alert')).toHaveCount(1);
      await expectButtons(dialog, [create]);
      // The field that takes the focus is clear of the pinned foot.
      await expect(dialog.getByLabel('Name')).toBeFocused();
      await expectUncovered(dialog.getByLabel('Name'));
    });

    test(`ShareTemplate_WithThreePeople_ShouldShowItsButtons ${size}`, async ({ mount, page }) => {
      await stubTemplatesApi(page, {
        sharing: {
          json: {
            ...templateSharing,
            level: 'named',
            viewers: [EMAIL, 'alex@team.example', 'mira@team.example'],
          },
        },
        setSharing: refused,
      });
      await mount(<TemplateShareDialogHarness templateId={id} name="Northwind kickoff" />);
      await page.getByTestId('open-template-share').click();
      const dialog = page.getByTestId(TEMPLATES_TEST_IDS.shareDialog);
      const done = dialog.getByTestId('template-share-done');
      await expect(dialog.getByTestId('sharing-chip')).toHaveCount(3);
      await fontsLoaded(page);
      await expectButtons(dialog, [done]);

      await dialog.getByRole('radio', { name: 'Private' }).click();

      const reason = dialog.getByRole('alert');
      await expect(reason).toContainText(REFUSAL);
      await expectUncovered(reason);
      await expect(dialog.locator('footer').getByRole('alert')).toHaveCount(1);
      await expectButtons(dialog, [done]);
    });
  });
}

for (const [size, phone] of SIZES) {
  test.describe(`${size} at 200% text`, () => {
    test.use(phone);

    test(`ShareTemplate_WhenTheTextIsTwiceAsLarge_ShouldNotScrollSideways ${size}`, async ({
      mount,
      page,
    }) => {
      await stubTemplatesApi(page, {
        sharing: { json: { ...templateSharing, level: 'named', viewers: [EMAIL] } },
      });
      await mount(<TemplateShareDialogHarness templateId={id} name="Northwind kickoff" />);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await page.getByTestId('open-template-share').click();
      const dialog = page.getByTestId(TEMPLATES_TEST_IDS.shareDialog);
      await expect(dialog.getByTestId('sharing-chip')).toHaveCount(1);
      await fontsLoaded(page);

      // An address has room to be read, not a letter a line.
      const address = (await dialog.getByTestId('sharing-chip-email').boundingBox())!;
      expect(address.width).toBeGreaterThanOrEqual(100);
      await expectButtons(dialog, [dialog.getByTestId('template-share-done')]);
    });
  });
}

for (const [size, phone] of SIZES) {
  test.describe(`${size} at 200% text, the new template dialog`, () => {
    test.use(phone);

    test(`NewTemplate_WhenTheTextIsTwiceAsLarge_ShouldNotScrollSideways ${size}`, async ({
      mount,
      page,
    }) => {
      await mount(<NewTemplateDialog builtIn={templates.builtIn} onClose={() => {}} />, route);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      const dialog = page.getByTestId(TEMPLATES_TEST_IDS.newDialog);
      await fontsLoaded(page);

      await expectButtons(dialog, [
        dialog.getByTestId(TEMPLATES_TEST_IDS.newCreate),
        dialog.getByRole('button', { name: 'Cancel' }),
      ]);
    });
  });
}
