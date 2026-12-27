import { test } from '@playwright/experimental-ct-react';
import { deckPage } from '../../test-support/fixtures/screens';
import { inside, openRoute } from '../../test-support/phoneRoutes';

for (const width of [360, 320]) {
  test(`the Present menu opens inside a ${width} px screen`, async ({ mount, page }) => {
    await openRoute(mount, page, `/decks/${deckPage.id}`, width);
    await page.getByTestId('present-menu').click();

    await inside(page.getByRole('menu', { name: 'More ways to present' }), width);
  });
}
