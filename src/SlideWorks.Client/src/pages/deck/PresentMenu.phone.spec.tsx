import { test } from '@playwright/experimental-ct-react';
import { deckPage } from '../../test-support/fixtures/screens';
import { PHONE } from '../../test-support/phone';
import { inside, openRoute } from '../../test-support/phoneRoutes';

test.use(PHONE);

for (const width of [360, 320]) {
  test(`the Present menu opens inside a ${width} px screen`, async ({ mount, page }) => {
    await openRoute(mount, page, `/decks/${deckPage.id}`, width);
    await page.getByTestId('present-menu').click();

    await inside(page.getByRole('menu', { name: 'More ways to present' }), width);
  });
}
