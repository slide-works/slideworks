import { test, expect } from '@playwright/experimental-ct-react';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import { adminTranslations, noModels } from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';

// The OpenRouter seams (SW-1261 C10) are placed but empty: these only check that the tab mounts around them. The add
// form and the card actions have their own specs when they are real.
const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const VIEW = '/api/admin/translations';

test('models tab with OpenRouter seams mounts', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: adminTranslations } });
  await mount(<AdminTranslationsPage />, route);

  const cards = page.getByTestId(IDS.modelCards);
  await expect(cards).toContainText(
    'Self-hosted models come from the server config. OpenRouter models are added here.',
  );
  await expect(cards.getByTestId(IDS.modelCard)).toHaveCount(adminTranslations.models.length);
});

test('no-models tab mounts with the add seam', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: noModels } });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByTestId(IDS.noModels)).toContainText(
    'Add an OpenRouter model here, or add self-hosted models under Translation:Models',
  );
});
