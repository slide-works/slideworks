import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import { adminTranslations } from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };

async function open(page: Page) {
  await stubApi(page, {
    '/api/me': { json: admin },
    '/api/admin/translations': { json: adminTranslations },
  });
}

const cards = (page: Page) => page.getByTestId(IDS.modelCards);
const card = (page: Page, name: string) =>
  cards(page).getByTestId(IDS.modelCard).filter({ hasText: name });

test('cards show health, latency and slots', async ({ mount, page }) => {
  await open(page);
  await mount(<AdminTranslationsPage />, route);

  const hy = card(page, 'Hy-MT2 1.8B');
  await expect(hy.getByTestId(IDS.modelHealth)).toHaveText('Reachable');
  await expect(hy.getByTestId(IDS.modelLatency)).toHaveText('0.74 s / 1.31 s');
  await expect(hy.getByTestId(IDS.modelCalls)).toHaveText('412');
  await expect(hy.getByTestId(IDS.modelSlots)).toHaveText('Slots busy 1 of 2');
  await expect(hy.getByTestId(IDS.modelEndpoint)).toHaveText('http://llm-hymt2:8080');
  await expect(hy.getByTestId(IDS.modelLicence)).toHaveText('Apache 2.0');
  await expect(hy.getByTestId(IDS.modelGlossary)).toHaveText('Glossary and context sent');
  await expect(card(page, 'TranslateGemma 4B').getByTestId(IDS.modelHealth)).toHaveText(
    'Unreachable for 4 min',
  );
});

test('card shows text-only note for TranslateGemma', async ({ mount, page }) => {
  await open(page);
  await mount(<AdminTranslationsPage />, route);

  await expect(card(page, 'TranslateGemma 4B').getByTestId(IDS.modelGlossary)).toHaveText(
    'Text only: no glossary or context',
  );
});

test('screenshot: model cards', async ({ mount, page }) => {
  await open(page);
  await mount(<AdminTranslationsPage />, route);
  await expect(cards(page).getByTestId(IDS.modelCard)).toHaveCount(2);

  await expect(cards(page)).toHaveScreenshot('model-cards.png');
});
