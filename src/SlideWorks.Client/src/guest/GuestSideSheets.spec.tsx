import { PrivacySheet } from './PrivacySheet';
import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { SIDE_SHEET_WIDTH } from '@slideworks/core/layout/foldLayout';
import { guestView } from '../test-support/fixtures/guestStates';
import { ListenSheetHarness } from '../test-support/listen/ListenSheetHarness';
import { LanguageSheet } from './language/LanguageSheet';
import { LISTEN_TEST_IDS as LISTEN } from './listen/testIds';
import { GUEST_TEST_IDS } from './testIds';
import type { WebVoice } from './listen/types';

// Language and Listen open as side sheets on unfolded screens (D2, AC 4), as a 320-wide panel on a phone held sideways,
// and at the bottom on a phone held upright.
const kanya: WebVoice = { id: 'kanya', name: 'Kanya', lang: 'th-TH', local: true };
const translations = guestView('live').translations!;

const DUO_OPEN = { width: 890, height: 626 };
const UPRIGHT = { width: 770, height: 1020 };
const DUO_COVER = { width: 466, height: 678 };
const PHONE = { width: 390, height: 844 };
const SIDEWAYS = { width: 844, height: 390 };

type Size = { width: number; height: number };

const language = (page: Page) => page.getByTestId(GUEST_TEST_IDS.languageSheet);
const listen = (page: Page) => page.getByTestId(LISTEN.sheet);

async function expectSideSheet(sheet: ReturnType<typeof language>, size: Size) {
  const box = (await sheet.boundingBox())!;
  expect(box.x + box.width).toBeCloseTo(size.width, 0);
  expect(box.width).toBeCloseTo(SIDE_SHEET_WIDTH, 0);
  expect(box.y).toBeCloseTo(0, 0);
  expect(box.height).toBeCloseTo(size.height, 0);
}

async function expectBottom(sheet: ReturnType<typeof language>, size: Size) {
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(size.height, 0);
  expect(box.height).toBeLessThan(size.height);
  expect(box.width).toBeGreaterThan(size.width / 2);
}

const mountLanguage = (mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) =>
  mount(
    <LanguageSheet
      translations={translations}
      current="en"
      onPick={async () => {}}
      onClose={() => {}}
    />,
  );

for (const [name, size] of [
  ['WhenDuoOpen', DUO_OPEN],
  ['WhenUpright', UPRIGHT],
] as const) {
  test(`LanguageSheet_${name}_ShouldOpenOnTheRight`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await mountLanguage(mount);
    await expectSideSheet(language(page), size);
  });

  test(`ListenSheet_${name}_ShouldOpenOnTheRight`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await mount(<ListenSheetHarness language="th" voices={[kanya]} />);
    await expectSideSheet(listen(page), size);
  });
}

for (const [name, size] of [
  ['WhenDuoOpen', DUO_OPEN],
  ['WhenUpright', UPRIGHT],
] as const) {
  test(`PrivacySheet_${name}_ShouldOpenOnTheRight`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await mount(<PrivacySheet onClose={() => {}} />);
    await expectSideSheet(page.getByTestId(GUEST_TEST_IDS.privacySheet), size);
  });
}

test('PrivacySheet_WhenDuoCover_ShouldOpenAtTheBottom', async ({ mount, page }) => {
  await page.setViewportSize(DUO_COVER);
  await mount(<PrivacySheet onClose={() => {}} />);
  await expectBottom(page.getByTestId(GUEST_TEST_IDS.privacySheet), DUO_COVER);
});

test('LanguageSheet_WhenDuoCover_ShouldOpenAtTheBottom', async ({ mount, page }) => {
  await page.setViewportSize(DUO_COVER);
  await mountLanguage(mount);
  await expectBottom(language(page), DUO_COVER);
});

test('ListenSheet_WhenPhone_ShouldOpenAtTheBottom', async ({ mount, page }) => {
  await page.setViewportSize(PHONE);
  await mount(<ListenSheetHarness language="th" voices={[kanya]} />);
  await expectBottom(listen(page), PHONE);
});

test('ListenSheet_WhenSideAndClosed_ShouldReturnFocusToListen', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(<ListenSheetHarness language="th" voices={[kanya]} />);
  await page.getByTestId(LISTEN.sheetClose).click();
  await expect(listen(page)).toHaveCount(0);
  const opener = page.getByTestId('harness-open');
  await opener.focus();
  await opener.press('Enter');
  await expect(listen(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(listen(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('ListenSheet_WhenPhoneSideways_ShouldStay320Wide', async ({ mount, page }) => {
  await page.setViewportSize(SIDEWAYS);
  await mount(<ListenSheetHarness language="th" voices={[kanya]} placement="side" />);
  const box = (await listen(page).boundingBox())!;
  expect(box.x + box.width).toBeCloseTo(SIDEWAYS.width, 0);
  expect(box.width).toBeCloseTo(320, 0);
  expect(box.height).toBeCloseTo(SIDEWAYS.height, 0);
});

test('LanguageSheet_WhenSwitchFailsAsASideSheet_ShouldShowTheErrorAndStayOpen', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(DUO_OPEN);
  let closes = 0;
  await mount(
    <LanguageSheet
      translations={translations}
      current="en"
      onPick={() => Promise.reject(new Error('no'))}
      onClose={() => closes++}
    />,
  );
  await page.getByTestId(GUEST_TEST_IDS.languageOption).nth(2).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.languageError)).toHaveText(
    "Couldn't switch language. Try again.",
  );
  expect(closes).toBe(0);
  await expectSideSheet(language(page), DUO_OPEN);
});

test('screenshot: listen side sheet Duo open', async ({ mount, page }) => {
  await page.setViewportSize(DUO_OPEN);
  await mount(<ListenSheetHarness language="th" voices={[kanya]} />);
  await expect(page).toHaveScreenshot('listen-side-sheet-duo-open.png');
});
