import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { PHONE } from '../../test-support/phone';
import { inside, openRoute } from '../../test-support/phoneRoutes';
import { PICKER_TEST_IDS } from './picker/testIds';
import { PAGES_TEST_IDS } from './testIds';

test.use(PHONE);

for (const width of [360, 320]) {
  test(`the page picker and its Add button fit a ${width} px screen`, async ({ mount, page }) => {
    await openRoute(mount, page, `/playbooks/${playbookEditor.id}`, width);
    await page.getByRole('button', { name: /add a page/i }).click();
    const picker = page.getByTestId(PAGES_TEST_IDS.picker);

    await expect(picker).toBeVisible();
    expect(
      await picker.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth),
    ).toBeLessThanOrEqual(0);
    await inside(page.getByTestId(PICKER_TEST_IDS.add), width);
  });
}
