import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { createI18n } from '@slideworks/core/i18n';
import { QA_ASK_SHEET_TEST_IDS, QA_LIST_TEST_IDS, QA_TABS_TEST_IDS } from '../../qa/testIds';
import { LocationProbe } from '../../test-support/LocationProbe';
import { stubQuestionsApi } from '../../test-support/stubQuestionsApi';
import { audienceState, guestView, translationsOff } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { GUEST_TEST_IDS } from '../testIds';
import { LanguageSheet } from './LanguageSheet';

// The live sample deck offers en (primary), es, th and ja. The page starts in English with two lines still untranslated in
// Thai, the state SetLanguage answers with.
const english = audienceState({ language: { code: 'en', fallbackLines: 0 } });
const thai = audienceState({ language: { code: 'th', fallbackLines: 2 } });
const view = { ...guestView('live'), state: english };

async function mountGuest(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  guest = view,
) {
  await page.setViewportSize({ width: 390, height: 844 });
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  hub.setLanguageReply(thai);
  await stubApi(page, { '/api/join/482913': { json: guest } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  return hub;
}

const chip = (page: Page) => page.getByTestId(GUEST_TEST_IDS.languageChip);

test.describe('phone in Thai', () => {
  test.use({ locale: 'th-TH' });

  test('GuestLanguage_WhenPhoneLanguageOffered_ShouldStartInItWithBanner', async ({
    mount,
    page,
  }) => {
    const hub = await mountGuest(mount, page);
    await expect(chip(page)).toHaveText('ไทย');
    await expect(chip(page)).toHaveAccessibleName(
      createI18n('th').t('Read the slides in {language}', { language: 'ไทย' }),
    );
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toContainText(
      createI18n('th').t('Showing the slides in {language}.', { language: 'ไทย' }),
    );
    expect(hub.languageSets).toEqual([{ code: '482913', language: 'th' }]);
  });

  test('GuestLanguage_WhenReconnected_ShouldSetLanguageAgain', async ({ mount, page }) => {
    const hub = await mountGuest(mount, page);
    await expect.poll(() => hub.languageSets.length).toBe(1);
    hub.drop();
    await expect.poll(() => hub.languageSets.length, { timeout: 15_000 }).toBe(2);
    expect(hub.audienceJoins).toHaveLength(2);
    expect(hub.languageSets[1]).toEqual({ code: '482913', language: 'th' });
  });
});

test.describe('phone in Thai, on a deck with no Thai slides', () => {
  test.use({ locale: 'th-TH' });

  test('GuestLanguage_WhenDeckHasNoSlidesInIt_ShouldSayTheSlidesAreInThePrimary', async ({
    mount,
    page,
  }) => {
    const translations = view.translations!;
    const hub = await mountGuest(mount, page, {
      ...view,
      translations: {
        ...translations,
        languages: translations.languages.map((entry) =>
          entry.code === 'th' ? { ...entry, slides: 'none' as const, complete: 0 } : entry,
        ),
      },
    });

    await expect(chip(page)).toHaveText('ไทย');
    await expect.poll(() => hub.languageSets.length).toBe(1);
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toContainText(
      createI18n('th').t('This page is in {language}. The slides are in {primary}.', {
        language: 'ไทย',
        primary: new Intl.DisplayNames(['th'], { type: 'language' }).of('en')!,
      }),
    );
  });
});

test.describe('phone in Polish', () => {
  test.use({ locale: 'pl-PL' });

  test('GuestLanguage_WhenPhoneLanguageNotOffered_ShouldStartInPrimaryWithoutBanner', async ({
    mount,
    page,
  }) => {
    const hub = await mountGuest(mount, page);
    await expect(chip(page)).toHaveText('EN');
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toHaveCount(0);
    expect(hub.languageSets).toEqual([]);
  });
});

test('GuestLanguage_WhenOptionPicked_ShouldCallSetLanguageAndRemember', async ({ mount, page }) => {
  const hub = await mountGuest(mount, page);
  await chip(page).click();
  const sheet = page.getByTestId(GUEST_TEST_IDS.languageSheet);
  await expect(sheet.getByRole('heading', { name: 'Read the slides in' })).toBeVisible();
  const options = sheet.getByTestId(GUEST_TEST_IDS.languageOption);
  await expect(options).toHaveCount(16);
  const thai = sheet.locator('[data-language="th"]');
  await expect(thai).toContainText('ไทย');
  await expect(thai).toContainText('Thai');
  await expect(thai).toContainText('83% translated');
  await expect(sheet.locator('[data-language="es"]')).toContainText('Complete');

  await thai.click();

  await expect(sheet).toHaveCount(0);
  await expect(chip(page)).toHaveText('ไทย');
  expect(hub.languageSets).toEqual([{ code: '482913', language: 'th' }]);
  expect(await page.evaluate(() => sessionStorage.getItem('sw-guest-language:482913'))).toBe('th');
});

test('GuestLanguage_WhenTranslationsOff_ShouldShowThePrimaryChip', async ({ mount, page }) => {
  await mountGuest(mount, page, translationsOff(view));
  await expect(chip(page)).toHaveText('EN');
  await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toHaveCount(0);
  await expect(page.getByTestId(GUEST_TEST_IDS.fallbackNote)).toHaveCount(0);
});

test('GuestLanguage_WhenFallbackLines_ShouldShowNote', async ({ mount, page }) => {
  await mountGuest(mount, page, guestView('live'));
  await expect(page.getByTestId(GUEST_TEST_IDS.fallbackNote)).toHaveText(
    '2 lines on this slide are in English',
  );
});

test('GuestLanguage_WhenOneFallbackLine_ShouldShowSingularNote', async ({ mount, page }) => {
  const one = guestView('live', { language: { code: 'th', fallbackLines: 1 } });
  await mountGuest(mount, page, one);
  await expect(page.getByTestId(GUEST_TEST_IDS.fallbackNote)).toHaveText(
    '1 line on this slide is in English',
  );
});

test('GuestLanguage_WhenNoFallbackLines_ShouldHideNote', async ({ mount, page }) => {
  await mountGuest(mount, page);
  await expect(page.getByTestId(GUEST_TEST_IDS.fallbackNote)).toHaveCount(0);
});

test('GuestLanguage_WhenSetLanguageFails_ShouldShowMessageAndStay', async ({ mount, page }) => {
  const hub = await mountGuest(mount, page);
  hub.fail('SetLanguage', 'not_joined');
  await chip(page).click();
  await page.locator('[data-language="th"]').click();

  await expect(page.getByTestId(GUEST_TEST_IDS.languageError)).toHaveText(
    "Couldn't switch language. Try again.",
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.languageSheet)).toBeVisible();
  await expect(chip(page)).toHaveText('EN');
  expect(await page.evaluate(() => sessionStorage.getItem('sw-guest-language:482913'))).toBeNull();
});

test('GuestLanguage_WhenEscapePressed_ShouldCloseSheetAndFocusChip', async ({ mount, page }) => {
  await mountGuest(mount, page);
  await chip(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.languageSheet)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId(GUEST_TEST_IDS.languageSheet)).toHaveCount(0);
  await expect(chip(page)).toBeFocused();
});

test.describe('phone in Thai, banner', () => {
  test.use({ locale: 'th-TH' });

  test('GuestLanguage_WhenBannerChangePressed_ShouldOpenSheetAndHideBanner', async ({
    mount,
    page,
  }) => {
    await mountGuest(mount, page);
    await page.getByTestId(GUEST_TEST_IDS.languageBannerChange).click();
    await expect(page.getByTestId(GUEST_TEST_IDS.languageSheet)).toBeVisible();
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toHaveCount(0);
  });
});

test('GuestLanguage_WhenSideways_ShouldRenderOnlyOneLanguageChip', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mountGuest(mount, page);
  await expect(chip(page)).toHaveCount(1);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(chip(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show slide controls' }).click();
  await expect(chip(page)).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(chip(page)).toHaveCount(1);
});

test('LanguageSheet_ShouldExplainItselfTickTheCurrentLanguageAndKeepCloseInView', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  let closes = 0;
  await mount(
    <LanguageSheet
      translations={view.translations!}
      current="th"
      presenter="Sam"
      onPick={async () => {}}
      onClose={() => closes++}
    />,
  );
  const sheet = page.getByTestId(GUEST_TEST_IDS.languageSheet);
  await expect(sheet).toContainText('Sam presents in English.');
  await expect(sheet).toContainText('Only your phone changes. The big screen stays in English.');
  await expect(page.locator('[data-language="th"]')).toContainText('✓');
  await expect(page.locator('[data-language="en"]')).not.toContainText('✓');

  await page.locator('[data-language]').last().scrollIntoViewIfNeeded();
  const close = page.getByTestId(GUEST_TEST_IDS.languageClose);
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.click();
  expect(closes).toBe(1);
});

// Names long and short, the current one last, so opening the sheet has to scroll to it.
const MANY = {
  ...view.translations!,
  languages: (
    [
      ['th', 'ไทย', 'some'],
      ['ja', '日本語', 'none'],
      ['ko', '한국어', 'some'],
      ['zh-Hans', '简体中文', 'none'],
      ['id', 'Bahasa Indonesia', 'some'],
      ['de', 'Deutsch', 'none'],
    ] as const
  ).map(([code, name, slides]) => ({
    code,
    name,
    englishName: name,
    short: name,
    slides,
    complete: 83,
  })),
};

for (const width of [320, 390]) {
  test(`LanguageSheet_WhenTextIs200PercentAt${width}_ShouldKeepNamesClearAndCloseInView`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 568 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await mount(
      <LanguageSheet
        translations={MANY}
        current="de"
        presenter="Sam"
        onPick={async () => {}}
        onClose={() => {}}
      />,
    );
    await expect(page.locator('[data-language="de"]')).toBeFocused();

    await expect(page.getByTestId(GUEST_TEST_IDS.languageClose)).toBeInViewport({ ratio: 1 });
    // Nothing drawn in a row lies over anything else drawn in it.
    const overlaps = await page.locator('[data-language]').evaluateAll((rows) =>
      rows.flatMap((row) => {
        const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        const boxes: DOMRect[] = [];
        for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          boxes.push(...range.getClientRects());
        }
        const over = boxes.some((a, i) =>
          boxes
            .slice(i + 1)
            .some(
              (b) =>
                a.left < b.right - 1 &&
                b.left < a.right - 1 &&
                a.top < b.bottom - 4 &&
                b.top < a.bottom - 4,
            ),
        );
        return over || row.scrollWidth > row.clientWidth ? [row.getAttribute('data-language')] : [];
      }),
    );
    expect(overlaps).toEqual([]);
  });
}

test('GuestLanguage_WhenSwitchFailsAndEscapePressedMeanwhile_ShouldKeepTheSheetAndMessage', async ({
  mount,
  page,
}) => {
  const translations = view.translations!;
  let closes = 0;
  await mount(
    <LanguageSheet
      translations={translations}
      current="en"
      onPick={() =>
        new Promise<void>((_, reject) => setTimeout(() => reject(new Error('no')), 400))
      }
      onClose={() => closes++}
    />,
  );
  await page.locator('[data-language="th"]').click();
  await page.keyboard.press('Escape');
  await page.getByTestId(GUEST_TEST_IDS.languageSheet).waitFor();

  await expect(page.getByTestId(GUEST_TEST_IDS.languageError)).toHaveText(
    "Couldn't switch language. Try again.",
  );
  expect(closes).toBe(0);
});

test.describe('phone in Thai, held and banner once', () => {
  test.use({ locale: 'th-TH' });

  test('GuestLanguage_WhenSetLanguageIsSlow_ShouldHoldTheFirstSlide', async ({ mount, page }) => {
    const hub = await stubDeckHub(page, { audience: { state: view.state } });
    hub.setLanguageReply(thai);
    hub.holdLanguage();
    await stubApi(page, { '/api/join/482913': { json: view } });
    await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
    await expect.poll(() => hub.languageSets.length).toBe(1);
    await page.waitForTimeout(2500);
    await expect(page.getByTestId(GUEST_TEST_IDS.following)).toHaveCount(0);

    hub.releaseLanguage();
    await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
    await expect(chip(page)).toHaveText('ไทย');
  });

  test('GuestLanguage_WhenBannerShown_ShouldMarkItSeenForTheSession', async ({ mount, page }) => {
    await mountGuest(mount, page);
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toBeVisible();
    expect(
      await page.evaluate(() => sessionStorage.getItem('sw-guest-language-banner:482913')),
    ).toBe('1');
  });
});

test.describe('language sheet and app language', () => {
  const htmlLang = (page: Page) => page.evaluate(() => document.documentElement.lang);
  const where = (page: Page) => page.getByTestId('location');

  async function mountOnPath(
    mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
    page: Page,
    route: string,
    guest = view,
  ) {
    await page.setViewportSize({ width: 390, height: 844 });
    const hub = await stubDeckHub(page, { audience: { state: guest.state } });
    hub.setLanguageReply(thai);
    await stubApi(page, { '/api/join/482913': { json: guest } });
    await stubQuestionsApi(page, {});
    await mount(
      <LocationProbe>
        <AppRoutes />
      </LocationProbe>,
      { hooksConfig: { route } },
    );
    await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
    return hub;
  }

  test('GuestLanguage_WhenOptionPicked_ShouldChangeHtmlLangAndPath', async ({ mount, page }) => {
    await mountOnPath(mount, page, '/j/482913');
    await chip(page).click();
    await page.locator('[data-language="th"]').click();

    await expect(chip(page)).toHaveText('ไทย');
    expect(await htmlLang(page)).toBe('th');
    await expect(where(page)).toHaveText('/th/j/482913');
  });

  test('GuestLanguage_WhenSetLanguageFails_ShouldKeepHtmlLangAndPath', async ({ mount, page }) => {
    const hub = await mountOnPath(mount, page, '/j/482913');
    hub.fail('SetLanguage', 'not_joined');
    await chip(page).click();
    await page.locator('[data-language="th"]').click();

    await expect(page.getByTestId(GUEST_TEST_IDS.languageError)).toBeVisible();
    expect(await htmlLang(page)).toBe('en');
    await expect(where(page)).toHaveText('/j/482913');
  });

  test('GuestLanguage_WhenSheetOpened_ShouldListSixteenWithCoverage', async ({ mount, page }) => {
    await mountOnPath(mount, page, '/j/482913');
    await chip(page).click();
    const sheet = page.getByTestId(GUEST_TEST_IDS.languageSheet);

    await expect(sheet.getByTestId(GUEST_TEST_IDS.languageOption)).toHaveCount(16);
    await expect(sheet.locator('[data-language="en"]')).toContainText('Complete');
    await expect(sheet.locator('[data-language="th"]')).toContainText('83% translated');
    await expect(sheet.locator('[data-language="de"]')).toContainText('Slides in English');
  });

  test('GuestLanguage_WhenOpenedOnThaiPath_ShouldStartInThaiWithBanner', async ({
    mount,
    page,
  }) => {
    const hub = await mountOnPath(mount, page, '/th/j/482913');

    await expect(chip(page)).toHaveText('ไทย');
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toBeVisible();
    expect(hub.languageSets).toEqual([{ code: '482913', language: 'th' }]);
    expect(await htmlLang(page)).toBe('th');
  });

  test('GuestLanguage_WhenReconnectedAfterPick_ShouldSetHubLanguageAgainAndKeepApp', async ({
    mount,
    page,
  }) => {
    const hub = await mountOnPath(mount, page, '/j/482913');
    await chip(page).click();
    await page.locator('[data-language="th"]').click();
    await expect.poll(() => hub.languageSets.length).toBe(1);

    hub.drop();

    await expect.poll(() => hub.languageSets.length, { timeout: 15_000 }).toBe(2);
    expect(hub.languageSets[1]).toEqual({ code: '482913', language: 'th' });
    expect(await htmlLang(page)).toBe('th');
    await expect(where(page)).toHaveText('/th/j/482913');
  });

  test('GuestLanguage_WhenPickedWithAnAskDraft_ShouldKeepTheDraft', async ({ mount, page }) => {
    await mountOnPath(mount, page, '/j/482913');
    await page.getByTestId(QA_TABS_TEST_IDS.questionsTab).click();
    await page.getByTestId(QA_LIST_TEST_IDS.ask).click();
    await page.getByTestId(QA_ASK_SHEET_TEST_IDS.text).fill('Half a question');
    await page.getByTestId(QA_ASK_SHEET_TEST_IDS.close).click();

    await chip(page).click();
    await page.locator('[data-language="th"]').click();
    await expect(chip(page)).toHaveText('ไทย');
    await page.getByTestId(QA_TABS_TEST_IDS.questionsTab).click();
    await page.getByTestId(QA_LIST_TEST_IDS.ask).click();

    await expect(page.getByTestId(QA_ASK_SHEET_TEST_IDS.text)).toHaveValue('Half a question');
  });
});

test.describe('screenshots', () => {
  test.use({ locale: 'th-TH' });

  test('GuestLanguage screenshot of the banner and note', async ({ mount, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mountGuest(mount, page);
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toBeVisible();
    await expect(page.getByTestId(GUEST_TEST_IDS.fallbackNote)).toBeVisible();
    await expect(page).toHaveScreenshot('guest-language-banner-390.png');
  });

  test('GuestLanguage screenshot of the sheet', async ({ mount, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mountGuest(mount, page);
    await chip(page).click();
    await expect(page.getByTestId(GUEST_TEST_IDS.languageSheet)).toBeVisible();
    await expect(page).toHaveScreenshot('guest-language-sheet-390.png');
  });
});

test.describe('phone in German, on a narrow screen with large text', () => {
  test.use({ locale: 'de-DE' });

  test('GuestLanguage_WhenTextIsLarge_ShouldNotLayTheButtonOverTheWords', async ({
    mount,
    page,
  }) => {
    await mountGuest(mount, page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });

    const words = page.getByTestId(GUEST_TEST_IDS.languageBanner).locator('span').first();
    const text = (await words.boundingBox())!;
    const change = (await page.getByTestId(GUEST_TEST_IDS.languageBannerChange).boundingBox())!;
    expect(text.x + text.width <= change.x + 0.5 || text.y + text.height <= change.y + 0.5).toBe(
      true,
    );
    expect(await words.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
});
