import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import {
  adminTranslations,
  adminTranslationsTry,
  defaultDown,
  noModels,
  withOpenRouter,
} from '../../test-support/fixtures/adminTranslations';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import { TryTab } from './TryTab';
import type { TranslationTryRequest, TranslationTryResult } from './types';

const TRY = '**/api/admin/translations/try';
const HY = 'hy-mt2-1.8b';
const GEMMA = 'translategemma-4b';
const noop = () => Promise.resolve(null);

const tab = <TryTab view={adminTranslations} apply={noop} toast={() => undefined} />;

// Answers every Try with the result `answer` gives for the request's model, and records the requests.
async function stubTry(
  page: Page,
  answer: (request: TranslationTryRequest) => TranslationTryResult,
): Promise<TranslationTryRequest[]> {
  const requests: TranslationTryRequest[] = [];
  await page.route(TRY, (call) => {
    const request = call.request().postDataJSON() as TranslationTryRequest;
    requests.push(request);
    return call.fulfill({ json: answer(request) });
  });
  return requests;
}

const result = (changes: Partial<TranslationTryResult>): TranslationTryResult => ({
  ...adminTranslationsTry,
  ...changes,
});

async function type(page: Page, text: string) {
  await page.getByTestId(IDS.tryText).fill(text);
}

test('try as live shows translation and time', async ({ mount, page }) => {
  const requests = await stubTry(page, () => result({}));
  await mount(tab);
  await type(page, 'Next, how the team ships smaller changes');
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResultText)).toHaveText(adminTranslationsTry.text!);
  await expect(page.getByTestId(IDS.tryResultMeta)).toContainText('812 ms');
  await expect(page.getByTestId(IDS.tryResultMeta)).toContainText('tokens 64 → 31');
  await expect(page.getByTestId(IDS.tryResultMeta)).toContainText('No glossary sent');
  await expect(page.getByTestId(IDS.tryResultMeta)).toContainText(
    "Default model (the override's model is down)",
  );
  expect(requests).toEqual([
    { text: 'Next, how the team ships smaller changes', from: 'en', to: 'es' },
  ]);
  await expect(page.getByTestId(IDS.tryFooter)).toHaveText(
    'Try it calls the real engine and is counted in metrics as source=try. No slide glossary is sent from here.',
  );
});

test('try both shows two results side by side', async ({ mount, page }) => {
  const requests = await stubTry(page, (request) =>
    result({ modelId: request.modelId, via: 'forced', text: `from ${request.modelId}` }),
  );
  await mount(tab);
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'Both, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResult)).toHaveCount(2);
  await expect(page.getByTestId(IDS.tryResultText)).toHaveText([`from ${HY}`, `from ${GEMMA}`]);
  expect(requests.map((request) => request.modelId).sort()).toEqual([HY, GEMMA]);
});

test('try not supported shows model has no language', async ({ mount, page }) => {
  await stubTry(page, () =>
    result({ outcome: 'notSupported', text: null, modelId: GEMMA, via: 'forced' }),
  );
  await mount(tab);
  await page.getByTestId(IDS.tryTo).selectOption('yue');
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'TranslateGemma 4B' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryOutcome)).toContainText(
    'TranslateGemma 4B has no Cantonese. Live sentences never go to it for this pair.',
  );
});

test('try timed out shows timeout message', async ({ mount, page }) => {
  await stubTry(page, () =>
    result({ outcome: 'timedOut', text: null, modelId: GEMMA, via: 'forced' }),
  );
  await mount(tab);
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'TranslateGemma 4B' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryOutcome)).toContainText('TranslateGemma 4B timed out');
  await expect(page.getByTestId(IDS.tryOutcome)).toContainText('No answer within 6000 ms.');
});

test('try timed out without a model shows no zero milliseconds', async ({ mount, page }) => {
  await stubTry(page, () =>
    result({ outcome: 'timedOut', text: null, modelId: null, via: 'none' }),
  );
  await mount(tab);
  await type(page, 'Hello');
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryOutcome)).toContainText('No answer in time.');
  await expect(page.getByTestId(IDS.tryOutcome)).not.toContainText('0 ms');
});

test('translate is disabled for empty text and for the same language', async ({ mount, page }) => {
  await mount(tab);
  await expect(page.getByTestId(IDS.tryTranslate)).toBeDisabled();
  await type(page, 'Hello');
  await expect(page.getByTestId(IDS.tryTranslate)).toBeEnabled();
  await page.getByTestId(IDS.tryTo).selectOption(await page.getByTestId(IDS.tryFrom).inputValue());
  await expect(page.getByTestId(IDS.tryTranslate)).toBeDisabled();
});

test('try refused shows server message', async ({ mount, page }) => {
  await page.route(TRY, (call) =>
    call.fulfill({ status: 400, json: { error: 'Type some text to translate.' } }),
  );
  await mount(tab);
  await type(page, ' ');
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryError)).toHaveText('Type some text to translate.');
});

test("try unreachable server shows Can't reach SlideWorks", async ({ mount, page }) => {
  await page.route(TRY, (call) => call.abort('connectionrefused'));
  await mount(tab);
  await type(page, 'Hello');
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryError)).toHaveText("Can't reach SlideWorks");
});

test('translate is inert while running', async ({ mount, page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await page.route(TRY, async (call) => {
    calls += 1;
    await gate;
    await call.fulfill({ json: adminTranslationsTry });
  });
  await mount(tab);
  await type(page, 'Hello');
  await page.getByTestId(IDS.tryTranslate).click();
  await expect(page.getByText('Translating…')).toBeVisible();
  await expect(page.getByTestId(IDS.tryTranslate)).toBeDisabled();
  expect(calls).toBe(1);

  release();
  await expect(page.getByTestId(IDS.tryResultText)).toBeVisible();
});

test('screenshot: try it with two results', async ({ mount, page }) => {
  await stubTry(page, (request) =>
    result({ modelId: request.modelId, via: 'forced', text: `Translated by ${request.modelId}` }),
  );
  await mount(tab);
  await type(page, 'Next, how the team ships smaller changes');
  await page.getByRole('radio', { name: 'Both, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();
  await expect(page.getByTestId(IDS.tryResult)).toHaveCount(2);
  await expect(page.getByTestId(IDS.tryTab)).toHaveScreenshot('try-tab-both.png');
});

const OR = 'or-gemini-2.5-flash-lite';
const orTab = <TryTab view={withOpenRouter} apply={noop} toast={() => undefined} />;

test('three models offer all 3 side by side and send three requests', async ({ mount, page }) => {
  const requests = await stubTry(page, (request) =>
    result({ modelId: request.modelId, via: 'forced', text: `from ${request.modelId}` }),
  );
  await mount(orTab);
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'All 3, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResult)).toHaveCount(3);
  await expect(page.getByTestId(IDS.tryResultText)).toHaveCount(3);
  expect(requests.map((request) => request.modelId).sort()).toEqual([HY, OR, GEMMA].sort());
});

test('two models still offer both side by side', async ({ mount, page }) => {
  await mount(tab);
  await expect(page.getByRole('radio', { name: 'Both, side by side' })).toHaveCount(1);
  await expect(page.getByRole('radio', { name: /^All / })).toHaveCount(0);
});

test('an openrouter result carries the chip', async ({ mount, page }) => {
  await stubTry(page, (request) =>
    result({ modelId: request.modelId, via: 'forced', text: `from ${request.modelId}` }),
  );
  await mount(orTab);
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'All 3, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResultText)).toHaveCount(3);
  await expect(page.getByTestId(IDS.tryResultOpenRouter)).toHaveCount(1);
  await expect(
    page
      .getByTestId(IDS.tryResult)
      .filter({ has: page.getByTestId(IDS.tryResultOpenRouter) })
      .getByTestId(IDS.tryResultText),
  ).toHaveText(`from ${OR}`);
});

test('the footer names the openrouter key only when there is an openrouter model', async ({
  mount,
  page,
}) => {
  await mount(orTab);
  await expect(page.getByTestId(IDS.tryFooter)).toHaveText(
    "Try it calls the real engine and is counted in metrics as source=try. No slide glossary is sent from here. The OpenRouter models are charged to the server's OpenRouter key.",
  );
});

test('a slow model settles its own card, in any order', async ({ mount, page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(TRY, async (call) => {
    const request = call.request().postDataJSON() as TranslationTryRequest;
    if (request.modelId === OR) await gate;
    return call.fulfill({
      json: result({ modelId: request.modelId, via: 'forced', text: `from ${request.modelId}` }),
    });
  });
  await mount(orTab);
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'All 3, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResultText)).toHaveCount(2);
  await expect(page.getByText('Translating…')).toHaveCount(1);
  release();
  await expect(page.getByTestId(IDS.tryResultText)).toHaveCount(3);
});

test('swap turns the languages round', async ({ mount, page }) => {
  await mount(tab);

  await page.getByRole('button', { name: 'Swap languages' }).click();

  await expect(page.getByTestId(IDS.tryFrom)).toHaveValue('es');
  await expect(page.getByTestId(IDS.tryTo)).toHaveValue('en');
});

test('a sample fills the text and the languages', async ({ mount, page }) => {
  await mount(tab);

  await page.getByRole('button', { name: 'Audience question (Thai)' }).click();

  await expect(page.getByTestId(IDS.tryFrom)).toHaveValue('th');
  await expect(page.getByTestId(IDS.tryTo)).toHaveValue('en');
  await expect(page.getByTestId(IDS.tryText)).toHaveValue(/คำถาม/);
});

test('a language is named once when both names are the same', async ({ mount, page }) => {
  await mount(tab);

  await expect(page.getByTestId(IDS.tryFrom).locator('option[value="en"]')).toHaveText('English');
});

test('as live names the model, and side by side marks the one live uses', async ({
  mount,
  page,
}) => {
  await stubTry(page, (request) =>
    result({ modelId: request.modelId, via: 'forced', ms: 2400, text: `from ${request.modelId}` }),
  );
  await mount(tab);
  await expect(page.getByRole('radio', { name: 'As live: Hy-MT2 1.8B' })).toBeChecked();
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'Both, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResultText)).toHaveCount(2);
  await expect(page.getByTestId(IDS.tryResult).filter({ hasText: 'live uses this' })).toHaveCount(
    1,
  );
  await expect(page.getByTestId(IDS.tryResult).first()).toHaveClass(/border-l-accent/);
  await expect(page.getByTestId(IDS.tryResultMeta).first().getByText('2400 ms')).toHaveClass(
    /text-warn/,
  );
});

test('the next translate moves the answers to Earlier tries', async ({ mount, page }) => {
  let count = 0;
  await stubTry(page, () => result({ ms: 700, text: `answer ${++count}` }));
  await mount(tab);
  await type(page, 'Hello');
  await page.getByTestId(IDS.tryTranslate).click();
  await expect(page.getByTestId(IDS.tryResultText)).toHaveText('answer 1');
  const earlier = page.getByRole('table', { name: 'Earlier tries' });
  await expect(earlier).toHaveCount(0);

  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResultText)).toHaveText('answer 2');
  await expect(earlier.getByRole('row').nth(1)).toContainText('en → es');
  await expect(earlier.getByRole('row').nth(1)).toContainText('answer 1');
  await expect(earlier.getByText('700 ms')).toHaveClass(/text-ok/);
});

test('with no models it says so and offers no Translate', async ({ mount, page }) => {
  await mount(<TryTab view={noModels} apply={noop} toast={() => undefined} />);

  await expect(page.getByTestId(IDS.noModels)).toContainText('No translation models are set up');
  await expect(page.getByTestId(IDS.tryTranslate)).toHaveCount(0);
  const card = (await page.getByTestId(IDS.noModels).boundingBox())!;
  const add = (await page.getByTestId(IDS.openRouterAdd).boundingBox())!;
  expect(add.x - card.x).toBeLessThan(24);
});

test('a pair with its model and the default down has no live marker', async ({ mount, page }) => {
  await stubTry(page, (request) => result({ modelId: request.modelId, via: 'forced' }));
  await mount(<TryTab view={defaultDown} apply={noop} toast={() => undefined} />);
  await page.getByTestId(IDS.tryTo).selectOption('yue');
  await expect(page.getByRole('radio', { name: 'As live: Hy-MT2 1.8B (down)' })).toBeChecked();
  await type(page, 'Hello');
  await page.getByRole('radio', { name: 'Both, side by side' }).check();
  await page.getByTestId(IDS.tryTranslate).click();

  await expect(page.getByTestId(IDS.tryResultText)).toHaveCount(2);
  await expect(page.getByText('live uses this')).toHaveCount(0);
});
