import { test, expect } from '@playwright/experimental-ct-react';
import { ADMIN_SPEECH_TEST_IDS as IDS } from '../speech/testIds';
import type { AdminSpeechView } from '../speech/types';
import { adminSpeech } from '../../test-support/fixtures/adminSpeech';
import { stubApi } from '../../test-support/stubApi';
import { SpeechTab } from './SpeechTab';

const VIEW = '/api/admin/speech';
const V3 = 'parakeet-tdt-0.6b-v3-int8';
const V2 = 'parakeet-tdt-0.6b-v2-int8';

// The view after v2 is made active for English.
function v2Active(): AdminSpeechView {
  const view = adminSpeech();
  for (const model of view.models) {
    if (model.id === V2) model.active = true;
    if (model.id === V3) model.active = false;
  }
  return view;
}

test('SpeechTab_WhenMakeActiveTapped_ShouldPutActiveAndShowView', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  const puts: string[] = [];
  await page.route(`**${VIEW}/models/${V2}/active`, (call) => {
    puts.push(call.request().method());
    return call.fulfill({ json: v2Active() });
  });
  await mount(<SpeechTab />);

  await expect(page.getByRole('button', { name: `Make ${V3} active` })).toHaveCount(0);
  await page.getByRole('button', { name: `Make ${V2} active` }).click();

  await expect(page.getByRole('button', { name: `Make ${V3} active` })).toBeVisible();
  await expect(page.getByRole('button', { name: `Make ${V2} active` })).toHaveCount(0);
  await expect(page.getByTestId(IDS.modelActive)).toHaveCount(2);
  expect(puts).toEqual(['PUT']);
  await expect(page.locator(`[data-model-id="${V2}"]`)).toBeFocused();
});

test('SpeechTab_WhenRemoveAccepted_ShouldMoveFocusToTheManifest', async ({ mount, page }) => {
  const after = adminSpeech();
  after.models = after.models.filter((model) => model.id !== V2);
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await page.route(`**${VIEW}/models/${V2}`, (call) => call.fulfill({ json: after }));
  await mount(<SpeechTab />);

  await page.getByRole('button', { name: `Remove ${V2}` }).click();

  await expect(page.getByRole('button', { name: `Remove ${V2}` })).toHaveCount(0);
  await expect(page.getByTestId(IDS.models)).toBeFocused();
});

test('SpeechTab_WhenFileRowRemoved_ShouldMoveFocusToAddAFile', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await mount(<SpeechTab />);
  await page.getByRole('button', { name: 'Add a file' }).click();

  await page.getByRole('button', { name: 'Remove file 2' }).click();

  await expect(page.getByRole('button', { name: 'Add a file' })).toBeFocused();
});

test('SpeechTab_WhenRemoveRefused_ShouldShowServerMessage', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await page.route(`**${VIEW}/models/${V3}`, (call) =>
    call.fulfill({ status: 409, json: { error: 'Make another model active for English first.' } }),
  );
  await mount(<SpeechTab />);

  await page.getByRole('button', { name: `Remove ${V3}` }).click();

  await expect(page.getByTestId(IDS.error)).toHaveText(
    'Make another model active for English first.',
  );
  await expect(page.getByTestId(IDS.modelRow)).toHaveCount(3);
});

test('SpeechTab_WhenWriteCannotBeSent_ShouldSayCannotReach', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await page.route(`**${VIEW}/models/${V2}/active`, (call) => call.abort('connectionrefused'));
  await mount(<SpeechTab />);

  await page.getByRole('button', { name: `Make ${V2} active` }).click();

  await expect(page.getByTestId(IDS.error)).toHaveText("Can't reach SlideWorks");
});

test('SpeechTab_WhenViewRefused_ShouldShowServerMessage', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { status: 403, json: { error: 'Admins only' } } });
  await mount(<SpeechTab />);

  await expect(page.getByTestId(IDS.failed)).toHaveText('Admins only');
  await expect(page.getByTestId(IDS.models)).toHaveCount(0);
});

test('SpeechTab_WhenModelsLoaded_ShouldGroupByLanguage', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await mount(<SpeechTab />);

  const english = page.getByRole('heading', { name: 'English' });
  await expect(english).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Voice detector' })).toBeVisible();
  await expect(page.getByTestId(IDS.modelRow)).toHaveCount(3);
  await expect(page.getByTestId(IDS.modelRow).first()).toContainText(
    `${V3}640 MBCC-BY-4.0Added 2 Nov 2026Active`,
  );
});

test('SpeechTab_WhenLatencyRows_ShouldShowPercentiles', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await mount(<SpeechTab />);

  await expect(page.getByTestId(IDS.windowLabel)).toHaveText('Last 30 days');
  const rows = page.getByTestId(IDS.latencyRow);
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole('cell')).toHaveText([
    'gemma-3-4b-it',
    '412',
    '240 ms',
    '310 ms',
    '780 ms',
    '45 ms',
    '120 ms',
    '3%',
  ]);
  await expect(rows.nth(1).getByRole('cell')).toHaveText([
    'As heard',
    '96',
    '235 ms',
    '—',
    '—',
    '38 ms',
    '95 ms',
    '0%',
  ]);
});

test('SpeechTab_WhenCleanupRows_ShouldShowHeadersAndValues', async ({ mount, page }) => {
  const view = adminSpeech();
  view.cleanup.push({
    modelId: 'quiet-model',
    lines: 3,
    p50Ms: null,
    p95Ms: null,
    cleanedPercent: 0,
    droppedPercent: 0,
    fallbackPercent: 100,
  });
  await stubApi(page, { [VIEW]: { json: view } });
  await mount(<SpeechTab />);

  await expect(page.getByTestId(IDS.cleanup).getByRole('columnheader')).toHaveText([
    'Cleanup model',
    'Lines',
    'p50',
    'p95',
    'Cleaned',
    'Dropped',
    'Fell back',
  ]);
  const rows = page.getByTestId(IDS.cleanupRow);
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole('rowheader')).toHaveText('cleanup');
  await expect(rows.nth(1).getByRole('rowheader')).toHaveText('quiet-model');
  await expect(rows.nth(0).getByRole('cell')).toHaveText([
    '508',
    '410 ms',
    '790 ms',
    '31%',
    '4%',
    '2%',
  ]);
  await expect(rows.nth(1).getByRole('cell')).toHaveText(['3', '–', '–', '0%', '0%', '100%']);
});

test('SpeechTab_WhenNoCleanupRows_ShouldSayNoLinesWereCleaned', async ({ mount, page }) => {
  const view = adminSpeech();
  view.cleanup = [];
  await stubApi(page, { [VIEW]: { json: view } });
  await mount(<SpeechTab />);

  await expect(page.getByTestId(IDS.cleanupEmpty)).toHaveText(
    'No lines were cleaned in this period.',
  );
  await expect(page.getByTestId(IDS.cleanup)).toHaveCount(0);
});

test('SpeechTab_WhenModelAdded_ShouldPostInputAndClearForm', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  const posts: unknown[] = [];
  const added = adminSpeech();
  added.models.push({
    id: 'typhoon-asr-115m',
    purpose: 'stt',
    languages: ['th'],
    bytes: 123456789,
    active: true,
    licence: 'Apache-2.0',
    addedLabel: '29 Nov 2026',
  });
  await page.route(`**${VIEW}/models`, (call) => {
    posts.push(call.request().postDataJSON());
    return call.fulfill({ json: added });
  });
  await mount(<SpeechTab />);

  await page.getByTestId(IDS.addId).fill('typhoon-asr-115m');
  await page.getByTestId(IDS.addModelType).fill('nemo_transducer');
  await page.getByTestId(IDS.addLanguages).fill('th');
  await page.getByTestId(IDS.addLicence).fill('Apache-2.0');
  await page.getByRole('combobox', { name: 'Role of file 1' }).selectOption('encoder');
  await page.getByRole('textbox', { name: 'Name of file 1' }).fill('encoder.onnx');
  await page
    .getByRole('textbox', { name: 'URL of file 1' })
    .fill('https://example.com/encoder.onnx');
  await page.getByRole('textbox', { name: 'Size in bytes of file 1' }).fill('1000');
  await page.getByRole('textbox', { name: 'SHA-256 of file 1' }).fill('ab'.repeat(32));
  await page.getByTestId(IDS.addSubmit).click();

  await expect(page.getByRole('heading', { name: 'Thai' })).toBeVisible();
  await expect(page.getByTestId(IDS.addId)).toHaveValue('');
  expect(posts).toEqual([
    {
      id: 'typhoon-asr-115m',
      purpose: 'stt',
      engine: 'sherpa-onnx',
      modelType: 'nemo_transducer',
      languages: ['th'],
      files: [
        {
          role: 'encoder',
          name: 'encoder.onnx',
          url: 'https://example.com/encoder.onnx',
          bytes: 1000,
          sha256: 'ab'.repeat(32),
        },
      ],
      licence: 'Apache-2.0',
    },
  ]);
});

test('SpeechTab_WhenAddRefused_ShouldShowServerMessageAndKeepForm', async ({ mount, page }) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await page.route(`**${VIEW}/models`, (call) =>
    call.fulfill({ status: 400, json: { error: 'Give the model an id.' } }),
  );
  await mount(<SpeechTab />);

  await page.getByTestId(IDS.addModelType).fill('nemo_transducer');
  await page.getByTestId(IDS.addSubmit).click();

  await expect(page.getByTestId(IDS.error)).toHaveText('Give the model an id.');
  await expect(page.getByTestId(IDS.addModelType)).toHaveValue('nemo_transducer');
});

test('screenshot: speech tab with two English models and a latency table', async ({
  mount,
  page,
}) => {
  await stubApi(page, { [VIEW]: { json: adminSpeech() } });
  await mount(<SpeechTab />);
  await expect(page.getByTestId(IDS.latencyRow)).toHaveCount(2);

  await expect(page.getByTestId(IDS.panel)).toHaveScreenshot('admin-speech-tab.png');
});
