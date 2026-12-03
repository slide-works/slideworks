import { test, expect } from '@playwright/experimental-ct-react';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import {
  adminTranslations,
  noModels,
  withOpenRouter,
} from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';

// The OpenRouter seams (SW-1261 C10) are real: the add button sits in the cards header and under the no-models line,
// and Remove sits on OpenRouter cards only. The form and the actions have their own specs.
const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const VIEW = '/api/admin/translations';

test('models tab places the add button in the header and Remove on OpenRouter cards only', async ({
  mount,
  page,
}) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: withOpenRouter } });
  await mount(<AdminTranslationsPage />, route);

  const cards = page.getByTestId(IDS.modelCards);
  await expect(cards).toContainText(
    'Self-hosted models come from the server config. OpenRouter models are added here.',
  );
  await expect(cards.getByTestId(IDS.openRouterAdd)).toBeEnabled();
  await expect(cards.getByTestId(IDS.modelCard)).toHaveCount(withOpenRouter.models.length);
  await expect(cards.getByTestId(IDS.modelRemove)).toHaveCount(
    withOpenRouter.models.filter((card) => card.adapter === 'openRouter').length,
  );
  await expect(
    cards.getByTestId(IDS.modelCard).filter({ hasText: adminTranslations.models[0].displayName }),
  ).not.toContainText('Remove');
});

test('no-models tab has the add button below its line', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: noModels } });
  await mount(<AdminTranslationsPage />, route);

  const panel = page.getByTestId(IDS.noModels);
  await expect(panel).toContainText(
    'Add an OpenRouter model here, or add self-hosted models under Translation:Models',
  );
  await expect(panel.getByTestId(IDS.openRouterAdd)).toBeVisible();
});
