import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS as CAPTIONS } from '../../captions/testIds';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { ListenProviderHarness } from '../../test-support/listen/ListenProviderHarness';
import { ListenSheetHarness, type ListenCall } from '../../test-support/listen/ListenSheetHarness';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import type { WebVoice } from './types';

const kanya: WebVoice = { id: 'kanya', name: 'Kanya', lang: 'th-TH', local: true };
const sinji: WebVoice = { id: 'sinji', name: 'Sin-ji', lang: 'zh-HK', local: true };
const meijia: WebVoice = { id: 'meijia', name: 'Mei-Jia', lang: 'zh-TW', local: true };
const view = guestView('live');
const LIVE = { state: 'live', pausedBy: null } as const;
const calls = (page: Page) => page.evaluate(() => window.__listenCalls ?? ([] as ListenCall[]));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.clear());
});

async function openGuest(
  page: Page,
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  language: string,
) {
  await page.addInitScript(
    (code) => sessionStorage.setItem('sw-guest-language:482913', code),
    language,
  );
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId('guest-slide')).toBeVisible();
  return hub;
}

test('ListenButton_WhenGuestReadsTranslation_ShouldShowBeforeHide', async ({ mount, page }) => {
  const hub = await openGuest(page, mount, 'th');
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated'));
  const listen = page.getByTestId(IDS.listenButton);
  await expect(listen).toBeVisible();
  await expect(listen).toHaveText('Listen');
  const before = await listen.evaluate(
    (el, id) => el.compareDocumentPosition(document.querySelector(`[data-testid="${id}"]`)!),
    CAPTIONS.guestHide,
  );
  expect(before & 4 /* DOCUMENT_POSITION_FOLLOWING */).toBeTruthy();
});

test('ListenButton_WhenGuestReadsSpeakersLanguage_ShouldNotShow', async ({ mount, page }) => {
  const hub = await openGuest(page, mount, 'en');
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { ...LIVE, listening: ['en'] }));
  hub.pushAudienceEvent(captionLine('partial', { seq: 3 }));
  await expect(page.getByTestId(CAPTIONS.guestStrip)).toBeVisible();
  await expect(page.getByTestId(IDS.listenButton)).toHaveCount(0);
});

test('ListenSheet_WhenStartTapped_ShouldStartWithChosenVoiceAndSpeed', async ({ mount, page }) => {
  const second: WebVoice = { id: 'narin', name: 'Narin', lang: 'th-TH', local: true };
  await mount(<ListenSheetHarness language="th" voices={[kanya, second]} />);
  await expect(page.getByTestId(IDS.sheet)).toContainText('Listen in ไทย');
  await expect(page.getByTestId(IDS.sheet)).toContainText('2 seconds after Sam Rivera says it');
  await page.getByTestId(IDS.voiceOption).filter({ hasText: 'Narin' }).click();
  await page.getByTestId(IDS.speed).filter({ hasText: '1.25×' }).click();
  await page.getByTestId(IDS.tryVoice).first().click();
  await page.getByTestId(IDS.start).click();
  expect(await calls(page)).toEqual([
    { call: 'preview', voiceId: 'kanya' },
    { call: 'start', choice: { voiceId: 'narin', rate: 1.25, zhHant: null } },
  ]);
  await expect(page.getByTestId(IDS.appLink)).toHaveText('get the SlideWorks app');
  // Remembered through C5's keys.
  expect(await page.evaluate(() => localStorage.getItem('sw.listen.rate'))).toBe('1.25');
  expect(await page.evaluate(() => localStorage.getItem('sw.listen.voice.th'))).toBe('narin');
});

test.describe('android', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36',
  });
  test('ListenSheet_WhenNoVoice_ShouldDisableStartAndShowHowToAddOne', async ({ mount, page }) => {
    await mount(<ListenSheetHarness language="th" voices={[]} />);
    await expect(page.getByTestId(IDS.noVoice)).toContainText('This phone has no ไทย voice.');
    await expect(page.getByTestId(IDS.sheet)).toContainText(
      'Add one: Settings › Text-to-speech › Preferred engine › Install voice data › ไทย. Then reopen this sheet.',
    );
    await expect(page.getByTestId(IDS.start)).toBeDisabled();
    await expect(page.getByTestId(IDS.keepReading)).toHaveText('Keep reading subtitles');
    await page.getByTestId(IDS.keepReading).click();
    await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
  });
});

test.describe('ios', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  test('ListenSheet_WhenNoVoice_ShouldDisableStartAndShowHowToAddOne', async ({ mount, page }) => {
    await mount(<ListenSheetHarness language="th" voices={[]} />);
    await expect(page.getByTestId(IDS.sheet)).toContainText(
      'Add one: Settings › Accessibility › Spoken Content › Voices › ไทย. Then reopen this sheet.',
    );
    await expect(page.getByTestId(IDS.start)).toBeDisabled();
  });
});

test('ListenSheet_WhenVoicesStillLoading_ShouldShowCheckingVoices', async ({ mount, page }) => {
  await mount(<ListenSheetHarness language="th" voices={null} />);
  await expect(page.getByTestId(IDS.voicesLoading)).toHaveText('Checking voices…');
  await expect(page.getByTestId(IDS.noVoice)).toHaveCount(0);
  await expect(page.getByTestId(IDS.start)).toBeDisabled();
});

test('ListenSheet_WhenZhHantGuest_ShouldOfferCantoneseAndMandarinAndRemember', async ({
  mount,
  page,
}) => {
  await mount(<ListenSheetHarness language="zh-Hant" voices={[sinji, meijia]} />);
  await expect(page.getByTestId(IDS.sheet)).toContainText('Listen in 繁體中文');
  const choices = page.getByTestId(IDS.zhHantChoice);
  await expect(choices).toHaveCount(2);
  await expect(choices.nth(0)).toContainText('粵語 Cantonese');
  await expect(choices.nth(0)).toContainText('Sin-ji · zh-HK');
  await expect(choices.nth(1)).toContainText('國語 Mandarin');
  await choices.nth(1).click();
  await page.getByTestId(IDS.start).click();
  expect((await calls(page)).at(-1)).toEqual({
    call: 'start',
    choice: { voiceId: 'meijia', rate: 1, zhHant: 'zh-TW' },
  });
  expect(await page.evaluate(() => localStorage.getItem('sw.listen.zhHant'))).toContain('zh-TW');
  await page.getByTestId(IDS.sheetClose).click();
  await page.getByTestId('harness-open').click();
  await expect(choices.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(choices.nth(0)).toHaveAttribute('aria-checked', 'false');
});

test('ListenSheet_WhenZhHantStartedWithDefault_ShouldRememberTheDefault', async ({
  mount,
  page,
}) => {
  await mount(<ListenSheetHarness language="zh-Hant" voices={[sinji, meijia]} />);
  expect(await page.evaluate(() => localStorage.getItem('sw.listen.zhHant'))).toBeNull();
  await page.getByTestId(IDS.start).click();
  expect((await calls(page)).at(-1)).toEqual({
    call: 'start',
    choice: { voiceId: 'sinji', rate: 1, zhHant: 'zh-HK' },
  });
  expect(await page.evaluate(() => localStorage.getItem('sw.listen.zhHant'))).toBe('zh-HK');
});

const voicesCalls = (page: Page) => page.evaluate(() => window.__listenEngine!.voicesCalls);

// Through the real ListenProvider and a fake speech engine (the engine is the only fake).
test('ListenSheet_WhenReopened_ShouldCheckVoicesAgain', async ({ mount, page }) => {
  await mount(<ListenProviderHarness language="th" voices={[kanya]} />);
  await page.getByTestId('harness-open').click();
  await expect(page.getByTestId(IDS.voiceOption)).toHaveCount(1);
  expect(await voicesCalls(page)).toBe(1);
  await page.getByTestId(IDS.sheetClose).click();
  await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
  await page.getByTestId('harness-open').click();
  await expect(page.getByTestId(IDS.voiceOption)).toHaveCount(1);
  expect(await voicesCalls(page)).toBe(2);
});

test('ListenSheet_WhenVoiceInstalledAfterNoVoice_ShouldEnableStartOnReopen', async ({
  mount,
  page,
}) => {
  await mount(<ListenProviderHarness language="th" voices={[]} />);
  await page.getByTestId('harness-open').click();
  await expect(page.getByTestId(IDS.noVoice)).toBeVisible();
  await expect(page.getByTestId(IDS.start)).toBeDisabled();
  await page.getByTestId(IDS.keepReading).click();
  await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
  await page.evaluate((voice) => {
    window.__listenEngine!.voiceList = [voice];
  }, kanya);
  await page.getByTestId('harness-open').click();
  await expect(page.getByTestId(IDS.voiceOption)).toHaveCount(1);
  await expect(page.getByTestId(IDS.noVoice)).toHaveCount(0);
  await expect(page.getByTestId(IDS.start)).toBeEnabled();
});

test('ListenSheet_WhenLandscape_ShouldOpenAsSidePanel', async ({ mount, page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await mount(<ListenSheetHarness language="th" voices={[kanya]} placement="side" />);
  const box = await page.getByTestId(IDS.sheet).boundingBox();
  expect(box!.x + box!.width).toBeCloseTo(844, 0);
  expect(box!.width).toBeLessThan(400);
  expect(box!.height).toBeCloseTo(390, 0);
});

test('screenshot: ListenSheet_WhenOpen_ShouldMatchScreenshot', async ({ mount, page }) => {
  await mount(<ListenSheetHarness language="th" voices={[kanya]} />);
  await expect(page).toHaveScreenshot('listen-sheet-open-390.png');
});

test('screenshot: ListenSheet_WhenNoVoice_ShouldMatchScreenshot', async ({ mount, page }) => {
  await mount(<ListenSheetHarness language="th" voices={[]} />);
  await expect(page).toHaveScreenshot('listen-sheet-no-voice-390.png');
});
