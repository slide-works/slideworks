import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { presentationState, presenterView } from '../../test-support/fixtures/presenting';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { LocationProbe } from '../../test-support/LocationProbe';
import { expectTouchSize, PHONE } from '../../test-support/phone';
import { inside, openRoute } from '../../test-support/phoneRoutes';
import { PresentMenu } from './PresentMenu';

test.use(PHONE);

for (const width of [360, 320]) {
  test(`the Present menu opens inside a ${width} px screen`, async ({ mount, page }) => {
    await openRoute(mount, page, `/decks/${deckPage.id}`, width);
    await page.getByTestId('present-menu').click();

    await inside(page.getByRole('menu', { name: 'More ways to present' }), width);
  });
}

test('PresentMenu_OnAPhone_ShouldOfferTheRemoteAndNoQrCodeOrPresenterView', async ({
  mount,
  page,
}) => {
  await mount(
    <LocationProbe>
      <PresentMenu view={{ ...deckPage, isOwner: true }} />
    </LocationProbe>,
  );
  await expectTouchSize(page.getByTestId('present-menu'));
  await page.getByTestId('present-menu').click();
  const item = (name: string) => page.getByTestId(`present-menu-${name}`);

  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await expect(item('this-phone')).toContainText('Use this phone as the remote');
  await expect(item('this-phone')).toContainText('Your notes, and Next and Previous.');
  await expect(item('presenter-view')).toHaveCount(0);
  await expect(item('phone')).toHaveCount(0);

  // The keys move through what is shown.
  await expect(item('player')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item('this-phone')).toBeFocused();
  await page.keyboard.press('End');
  await expect(item('pdf')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(item('player')).toBeFocused();

  await item('this-phone').click();
  await expect(page.getByTestId('location')).toHaveText(`/remote/${deckPage.id}`);
});

// The state is what makes the remote offer the presenter window.
test('PresentMenu_WhenThisPhoneIsUsedAsTheRemote_ShouldShowThePresenterWindowNote', async ({
  mount,
  page,
}) => {
  const view = presenterView();
  await stubDeckHub(page, { presentation: { state: presentationState() } });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${view.id}/presenter`]: { json: view },
  });
  await mount(
    <>
      <PresentMenu view={{ ...deckPage, id: view.id, isOwner: true }} />
      <AppRoutes />
    </>,
    { hooksConfig: { route: '/nowhere' } },
  );
  await page.getByTestId('present-menu').click();

  await page.getByTestId('present-menu-this-phone').click();

  await expect(page.getByTestId('presenter-window-note')).toBeVisible();
});
