import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { presenterView } from '../../test-support/fixtures/presenting';
import { deckPage } from '../../test-support/fixtures/screens';
import { LocationProbe } from '../../test-support/LocationProbe';
import { openPresenterWindow } from '../../test-support/openPresenterWindow';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { PresentMenu } from './PresentMenu';

const view = presenterView();
const deck = { ...deckPage, id: view.id, isOwner: true };

// Notes what window.open is asked for, and opens nothing.
const watchWindows = (page: Page) =>
  page.evaluate(() => {
    window.open = (url) => {
      document.body.dataset.opened = String(url);
      return null;
    };
  });

async function choosePresenterView(page: Page) {
  await page.getByTestId('present-menu').click();
  await page.getByTestId('present-menu-presenter-view').click();
}

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Sideways });

  test('PresenterView_WhenChosenOnATablet_ShouldOpenOnlyThePresenterWindow', async ({
    mount,
    page,
  }) => {
    await watchWindows(page);
    await mount(
      <LocationProbe>
        <PresentMenu view={deck} />
      </LocationProbe>,
    );
    await page.getByTestId('present-menu').click();
    await expect(page.getByTestId('present-menu-presenter-view')).toContainText(
      'Notes, next slide and timer here. A projector that mirrors this screen shows your notes too.',
    );

    await page.getByTestId('present-menu-presenter-view').click();

    await expect(page.getByTestId('location')).toHaveText(`/decks/${view.id}/present`);
    await expect(page.locator('body')).not.toHaveAttribute('data-opened');
  });

  test('PresenterView_WhenStartedWithOneWindow_ShouldNotSayAnAudienceWindowClosed', async ({
    mount,
    page,
  }) => {
    await openPresenterWindow(page);
    await watchWindows(page);
    await mount(
      <>
        <PresentMenu view={deck} />
        <AppRoutes />
      </>,
      { hooksConfig: { route: '/nowhere' } },
    );

    await choosePresenterView(page);

    await expect(page.getByTestId('presenter-now')).toBeVisible();
    await expect(page.getByTestId('presenter-audience-closed')).toHaveCount(0);
  });
});

test('PresenterView_WhenChosenWithAMouse_ShouldOpenBothWindows', async ({ mount, page }) => {
  await watchWindows(page);
  await mount(
    <LocationProbe>
      <PresentMenu view={deck} />
    </LocationProbe>,
  );

  await choosePresenterView(page);

  await expect(page.getByTestId('location')).toHaveText(`/decks/${view.id}/present`);
  await expect(page.locator('body')).toHaveAttribute(
    'data-opened',
    `/d/${view.id}/${deck.slug}?present`,
  );
});
