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
  await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelCredit)).toHaveText('–');
});

test('an openrouter card shows the credit left once a check has answered', async ({
  mount,
  page,
}) => {
  await open(page, entry({ creditLeft: '$8.42' }));
  await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelCredit)).toHaveText('$8.42');
});

const switchCases = [
  {
    name: 'an openrouter card lists only the switches that are on',
    on: { denyDataCollection: true, reasoningOff: true },
    text: 'Sent with provider.data_collection = deny · reasoning.enabled = false',
  },
  {
    name: 'an openrouter card lists reasoning off alone',
    on: { denyDataCollection: false, reasoningOff: true },
    text: 'Sent with reasoning.enabled = false',
  },
  {
    name: 'an openrouter card lists no data kept alone',
    on: { denyDataCollection: true, reasoningOff: false },
    text: 'Sent with provider.data_collection = deny',
  },
  {
    name: 'an openrouter card with both switches off has no request line',
    on: { denyDataCollection: false, reasoningOff: false },
    text: null,
  },
];

for (const one of switchCases) {
  test(one.name, async ({ mount, page }) => {
    await open(page, entry(one.on));
    await mount(<AdminTranslationsPage />, route);
    const request = card(page, OR_NAME).getByTestId(IDS.modelRequest);
    if (one.text === null) await expect(request).toHaveCount(0);
    else await expect(request).toHaveText(one.text);
  });
}

test('an openrouter card with a refused key shows the label and the hint', async ({
  mount,
  page,
}) => {
  const refused = entry({ healthHint: 'Check Translation__OpenRouter__ApiKey on the server.' });
  refused.models = refused.models.map((model) =>
    model.id === 'or-gemini-2.5-flash-lite'
      ? { ...model, health: 'down', healthLabel: 'OpenRouter refused the key for 3 min' }
      : model,
  );
  await open(page, refused);
  await mount(<AdminTranslationsPage />, route);

  const gemini = card(page, OR_NAME);
  await expect(gemini.getByTestId(IDS.modelHealth)).toHaveText(
    'OpenRouter refused the key for 3 min',
  );
  await expect(gemini.getByTestId(IDS.modelHealthHint)).toHaveText(
    'Check Translation__OpenRouter__ApiKey on the server.',
  );
  await expect(card(page, 'Hy-MT2 1.8B').getByTestId(IDS.modelHealthHint)).toHaveCount(0);
});

test('an openrouter card says who added it, or just when', async ({ mount, page }) => {
  await open(page, entry({ addedBy: 'Ada', addedLabel: '3 min ago' }));
  await mount(<AdminTranslationsPage />, route);
  await expect(card(page, OR_NAME).getByTestId(IDS.modelAdded)).toHaveText(
    'Added 3 min ago by Ada',
  );
});

test('an openrouter card with no adder says just when', async ({ mount, page }) => {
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

test('cards carry their model colour, a Default pill and a tint while down', async ({
  mount,
  page,
}) => {
  await open(page);
  await mount(<AdminTranslationsPage />, route);
  const hy = card(page, 'Hy-MT2 1.8B');
  const gemma = card(page, 'TranslateGemma 4B');

  await expect(hy).toHaveCSS('border-left-width', '4px');
  await expect(hy).toHaveClass(/border-l-accent/);
  await expect(gemma).toHaveClass(/border-l-violet/);
  await expect(hy.getByText('Default', { exact: true })).toHaveClass(/pill/);
  await expect(gemma).toHaveClass(/bg-bad-soft/);
  await expect(hy).not.toHaveClass(/bg-bad-soft/);
});
