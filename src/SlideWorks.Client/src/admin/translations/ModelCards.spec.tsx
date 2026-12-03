import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import { adminTranslations, withOpenRouter } from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import type { AdminOpenRouterModel, AdminTranslationsView } from './types';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };

async function open(page: Page, view: AdminTranslationsView = adminTranslations) {
  await stubApi(page, {
    '/api/me': { json: admin },
    '/api/admin/translations': { json: view },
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

const OR_NAME = 'Gemini 2.5 Flash Lite';

// The OpenRouter sample with the one entry changed as the server would send it.
function entry(changes: Partial<AdminOpenRouterModel>): AdminTranslationsView {
  const view = structuredClone(withOpenRouter);
  view.openRouterModels = view.openRouterModels.map((model) => ({ ...model, ...changes }));
  return view;
}

test('an openrouter card shows the chip, the remote model and the leaves-server note', async ({
  mount,
  page,
}) => {
  await open(page, withOpenRouter);
  await mount(<AdminTranslationsPage />, route);

  const gemini = card(page, OR_NAME);
  await expect(gemini.getByTestId(IDS.modelOpenRouterChip)).toHaveText('OpenRouter');
  await expect(gemini.getByTestId(IDS.modelEndpoint)).toHaveText(
    'OpenRouter · google/gemini-2.5-flash-lite',
  );
  await expect(gemini.getByTestId(IDS.modelLeavesServer)).toHaveText(
    'Live speech leaves this server: it goes to OpenRouter and the provider it picks.',
  );
});

test('an openrouter card shows credit left, or a dash before the first check', async ({
  mount,
  page,
}) => {
  await open(page, entry({ creditLeft: null }));
  const shown = await mount(<AdminTranslationsPage />, route);
  const credit = card(page, OR_NAME).getByTestId(IDS.modelCredit);
  await expect(credit).toHaveText('–');

  await shown.unmount();
  await open(page, entry({ creditLeft: '$8.42' }));
  await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelCredit)).toHaveText('$8.42');
});

test('an openrouter card lists only the switches that are on', async ({ mount, page }) => {
  await open(page, entry({ denyDataCollection: true, reasoningOff: true }));
  let shown = await mount(<AdminTranslationsPage />, route);
  const request = card(page, OR_NAME).getByTestId(IDS.modelRequest);
  await expect(request).toHaveText(
    'Sent with provider.data_collection = deny · reasoning.enabled = false',
  );

  await shown.unmount();
  await open(page, entry({ denyDataCollection: false, reasoningOff: true }));
  shown = await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelRequest)).toHaveText(
    'Sent with reasoning.enabled = false',
  );

  await shown.unmount();
  await open(page, entry({ denyDataCollection: true, reasoningOff: false }));
  shown = await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelRequest)).toHaveText(
    'Sent with provider.data_collection = deny',
  );

  await shown.unmount();
  await open(page, entry({ denyDataCollection: false, reasoningOff: false }));
  await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelRequest)).toHaveCount(0);
});

test('an openrouter card with a refused key shows the label and the hint', async ({
  mount,
  page,
}) => {
  await open(page, withOpenRouter);
  await mount(<AdminTranslationsPage />, route);

  const gemini = card(page, OR_NAME);
  await expect(gemini.getByTestId(IDS.modelHealth)).toHaveText(
    'Out of OpenRouter credit for 2 min',
  );
  await expect(gemini.getByTestId(IDS.modelHealthHint)).toHaveText(
    "Add credit, or raise this key's limit, on OpenRouter.",
  );
  await expect(card(page, 'Hy-MT2 1.8B').getByTestId(IDS.modelHealthHint)).toHaveCount(0);
});

test('an openrouter card says who added it, or just when', async ({ mount, page }) => {
  await open(page, entry({ addedBy: 'Ada', addedLabel: '3 min ago' }));
  const shown = await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelAdded)).toHaveText(
    'Added 3 min ago by Ada',
  );

  await shown.unmount();
  await open(page, entry({ addedBy: null, addedLabel: '3 min ago' }));
  await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelAdded)).toHaveText('Added 3 min ago');
});

test('a self-hosted card is unchanged', async ({ mount, page }) => {
  await open(page, withOpenRouter);
  await mount(<AdminTranslationsPage />, route);

  const hy = card(page, 'Hy-MT2 1.8B');
  for (const id of [
    IDS.modelOpenRouterChip,
    IDS.modelCredit,
    IDS.modelLeavesServer,
    IDS.modelRequest,
    IDS.modelHealthHint,
    IDS.modelAdded,
  ]) {
    await expect(hy.getByTestId(id)).toHaveCount(0);
  }
  await expect(hy.getByTestId(IDS.modelEndpoint)).toHaveText('http://llm-hymt2:8080');
});

test('screenshot: model cards', async ({ mount, page }) => {
  await open(page);
  await mount(<AdminTranslationsPage />, route);
  await expect(cards(page).getByTestId(IDS.modelCard)).toHaveCount(2);

  await expect(cards(page)).toHaveScreenshot('model-cards.png');
});
