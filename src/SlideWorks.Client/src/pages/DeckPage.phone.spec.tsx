import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { LooksView } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../test-support/fixtures/lookViewOf';
import { deckCorrectionsView } from '../test-support/fixtures/deckCorrections';
import { guestView } from '../test-support/fixtures/guestStates';
import { qaControlView } from '../test-support/fixtures/qaStates';
import { deckPage, me } from '../test-support/fixtures/screens';
import { talkList } from '../test-support/fixtures/talkResults';
import { translationsSample } from '../test-support/fixtures/translationsView';
import { gate } from '../test-support/gate';
import { RESULTS_TEST_IDS as RESULTS } from './results/testIds';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
  PHONE,
  SMALL_PHONE,
} from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { stubQaControlApi } from '../test-support/stubQaControlApi';
import { DECK_FILES_TEST_IDS as FILES } from '../deckFiles/testIds';
import { QA_SETTINGS_CARD_TEST_IDS as QA } from '../qa/testIds';
import { TRANSLATIONS_CARD_TEST_IDS as TRANSLATIONS } from '../translations/card/testIds';
import { SUBTITLE_CORRECTIONS_TEST_IDS as CORRECTIONS } from './deck/corrections/subtitleCorrectionsTestIds';

const deckPath = `/api/decks/${deckPage.id}`;
const route = (hash = '') => ({ hooksConfig: { route: `/decks/${deckPage.id}${hash}` } });
const CARDS = ['Look', 'Q&A and reactions', 'Translations', 'Subtitle corrections'];
const BODIES = ['look-panel', QA.card, TRANSLATIONS.card, CORRECTIONS.card];

const looks: LooksView = {
  templates: TEMPLATES.map(looksTemplateOf),
  palettes: PALETTES.map(looksPaletteOf),
};

async function stubs(page: Page, correctionsStatus = 200) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubQaControlApi(page, deckPage.id, { control: qaControlView('live') });
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: deckPage },
    [`${deckPath}/translations`]: { json: translationsSample },
  });
  await page.route('**/api/looks', (r) => r.fulfill({ json: looks }));
  await page.route(`**${deckPath}/corrections`, (r) =>
    r.fulfill({ status: correctionsStatus, json: deckCorrectionsView() }),
  );
}

const fold = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

for (const [size, options] of [
  ['360', PHONE],
  ['320', SMALL_PHONE],
] as const) {
  test.describe(`at ${size} px`, () => {
    test.use(options);

    test('DeckHeader_OnAPhone_ShouldPutPresentFirstAndDeleteLast', async ({ mount, page }) => {
      await stubs(page);
      // A talk with answers, so the header has every button it can have.
      await page.route(`**${deckPath}/results`, (r) => r.fulfill({ json: talkList }));
      await mount(<AppRoutes />, route());
      const results = page.getByTestId(RESULTS.link);
      const present = page.getByTestId('deck-present');
      const menu = page.getByTestId('present-menu');
      const share = page.getByTestId('deck-share');
      const talk = page.getByTestId('talk-length');
      const remove = page.getByTestId('deck-delete');
      const files = page.getByTestId(FILES.button);
      for (const button of [present, menu, files, results, share, talk, remove]) {
        await expectTouchSize(button);
      }

      const box = async (locator: typeof present) => (await locator.boundingBox())!;
      const row = await box(page.getByTestId('deck-title').locator('..'));
      // Present and its arrow fill a row of their own, above the rest.
      expect((await box(present)).x).toBeCloseTo(row.x, 0);
      const arrow = await box(menu);
      expect(arrow.x + arrow.width).toBeCloseTo(row.x + row.width, 0);
      expect((await box(files)).y).toBeGreaterThan(arrow.y + arrow.height);
      // Delete ends at the right edge, away from Share.
      const last = await box(remove);
      expect(last.x + last.width).toBeCloseTo(row.x + row.width, 0);
      const beside = await box(share);
      expect(last.y > beside.y || last.x - (beside.x + beside.width) > 8).toBe(true);
      await expectNoSidewaysScroll(page);

      await present.focus();
      for (const next of [menu, files, share, talk, results, remove]) {
        await page.keyboard.press('Tab');
        await expect(next).toBeFocused();
      }
    });

    test('SideCards_OnAPhone_ShouldStartClosedAndOpenOnTap', async ({ mount, page }) => {
      await stubs(page);
      await mount(<AppRoutes />, route());

      for (const [index, name] of CARDS.entries()) {
        const row = fold(page, name);
        const body = page.getByTestId(BODIES[index]);
        const heading = page.getByRole('heading', { name, exact: true });
        // Closed, the card can still be jumped to by its heading.
        await expect(heading).toHaveCount(1);
        await expectTouchSize(row);
        await expect(row).toHaveAttribute('aria-expanded', 'false');
        await expect(body).toBeAttached();
        await expect(body).toBeHidden();
        await row.tap();
        await expect(row).toHaveAttribute('aria-expanded', 'true');
        await expect(body).toBeVisible();
        // Open, the name still shows once, as the one heading.
        await expect(heading).toHaveCount(1);
        await expect(body.getByRole('heading', { includeHidden: true, name })).toBeHidden();
      }
      await expect(page.getByTestId('deck-activity')).toBeVisible();

      // The Translations switch stays at the right of its card.
      const card = (await page.getByTestId(TRANSLATIONS.card).boundingBox())!;
      const toggle = (await page.getByTestId(TRANSLATIONS.switch).boundingBox())!;
      expect(card.x + card.width - (toggle.x + toggle.width)).toBeLessThan(24);

      // What a finger ticks in the open cards.
      await expectTouchSize(page.getByTestId(TRANSLATIONS.switch));
      for (const id of [
        'look-draft',
        'look-tracker',
        'look-progress',
        'look-top-bar',
        QA.questionsOpen,
        QA.review,
        QA.showOnQaSlide,
      ]) {
        const label = page.locator('label', { has: page.getByTestId(id) });
        expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(43.9);
      }
      await expectNoSidewaysScroll(page);

      await fold(page, 'Look').tap();
      await expect(page.getByTestId('look-panel')).toBeHidden();
    });
  });
}

test.describe('with a long title on the narrowest phone', () => {
  test.use(SMALL_PHONE);

  test('DeckHeader_WithEveryButtonAndALongTitle_ShouldFit', async ({ mount, page }) => {
    const title = 'Unbreakable'.repeat(11);
    await stubs(page);
    await page.route(`**${deckPath}`, (r) => r.fulfill({ json: { ...deckPage, title } }));
    await page.route(`**${deckPath}/results`, (r) => r.fulfill({ json: talkList }));
    await mount(<AppRoutes />, route());

    await expect(page.getByTestId('deck-title')).toHaveText(title);
    for (const id of [RESULTS.link, 'deck-present', 'deck-share', 'talk-length', 'deck-delete']) {
      await expectTouchSize(page.getByTestId(id));
      await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
    }
    await expectNoSidewaysScroll(page);
  });
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('DeckHeader_WhenResultsArrives_ShouldLeaveShareAndTheTalkLengthInPlace', async ({
    mount,
    page,
  }) => {
    await stubs(page);
    const held = gate();
    await page.route(`**${deckPath}/results`, async (r) => {
      await held.opened;
      await r.fulfill({ json: talkList });
    });
    await mount(<AppRoutes />, route());
    const share = page.getByTestId('deck-share');
    const talk = page.getByTestId('talk-length');
    await expect(share).toBeVisible();
    await expect(talk).toBeVisible();
    await fontsLoaded(page);
    await expect(page.getByTestId(RESULTS.link)).toHaveCount(0);
    const before = [await share.boundingBox(), await talk.boundingBox()];

    held.release();

    await expect(page.getByTestId(RESULTS.link)).toBeVisible();
    expect([await share.boundingBox(), await talk.boundingBox()]).toEqual(before);
  });

  test('DeckHeader_AtTwiceTheTextSize_ShouldFit', async ({ mount, page }) => {
    await stubs(page);
    await page.route(`**${deckPath}/results`, (r) => r.fulfill({ json: talkList }));
    await mount(<AppRoutes />, route());
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fontsLoaded(page);
    const header = page.getByTestId('deck-title').locator('..');

    for (const id of [RESULTS.link, 'deck-present', 'deck-share', 'talk-length', 'deck-delete']) {
      const button = page.getByTestId(id);
      await button.scrollIntoViewIfNeeded();
      await expectTouchSize(button);
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    // Nothing in the header is wider than it.
    expect(await header.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await expectNoSidewaysScroll(page);
  });

  test('SideCard_WhenClosedWithAnUnsavedChoice_ShouldKeepIt', async ({ mount, page }) => {
    await stubs(page);
    await mount(<AppRoutes />, route());
    const row = fold(page, 'Subtitle corrections');
    await row.tap();
    await page.getByTestId(CORRECTIONS.add).tap();
    const heard = page.getByTestId(CORRECTIONS.heard(deckCorrectionsView().corrections.length + 1));
    await heard.fill('sir vay');

    await row.tap();
    await expect(heard).toBeHidden();
    await row.tap();

    await expect(heard).toHaveValue('sir vay');
  });

  test('SideCard_WhenAnErrorShowsInside_ShouldOpen', async ({ mount, page }) => {
    await stubs(page, 500);
    await mount(<AppRoutes />, route());
    const row = fold(page, 'Subtitle corrections');

    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId(CORRECTIONS.message)).toBeVisible();
    await expect(fold(page, 'Look')).toHaveAttribute('aria-expanded', 'false');

    // The same error still on screen does not open it again.
    await row.tap();
    await fold(page, 'Look').tap();
    await expect(row).toHaveAttribute('aria-expanded', 'false');
  });

  test('SideCard_WhenAHashLinkPointsAtIt_ShouldOpen', async ({ mount, page }) => {
    await stubs(page);
    await mount(<AppRoutes />, route('#translations'));

    await expect(fold(page, 'Translations')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId(TRANSLATIONS.card)).toBeInViewport();
    await expect(fold(page, 'Look')).toHaveAttribute('aria-expanded', 'false');
  });

  test('DeckHeader_WhenTurnedWithADialogOpen_ShouldKeepTheDialogModal', async ({ mount, page }) => {
    await stubs(page);
    await mount(<AppRoutes />, route());
    await page.getByTestId('talk-length').tap();
    const dialog = page.getByTestId('talk-length-dialog');
    await expect(dialog).toBeVisible();

    await page.setViewportSize({ width: 740, height: 360 });
    expect(await dialog.evaluate((element) => element.matches(':modal'))).toBe(true);
    await page.keyboard.press('Escape');

    // Then the wider order comes: Share first, Present last.
    const share = (await page.getByTestId('deck-share').boundingBox())!;
    await expect
      .poll(async () => (await page.getByTestId('deck-present').boundingBox())!.x)
      .toBeGreaterThan(share.x);
  });
});

test.describe('on a tablet turned while typing', () => {
  test.use({ hasTouch: true, viewport: { width: 1194, height: 834 } });

  test('SideCard_WhenTheScreenNarrowsWithTheFocusInside_ShouldStayOpen', async ({
    mount,
    page,
  }) => {
    await stubs(page);
    await mount(<AppRoutes />, route());
    await page.getByTestId(CORRECTIONS.add).tap();
    const heard = page.getByTestId(CORRECTIONS.heard(deckCorrectionsView().corrections.length + 1));
    await heard.tap();
    await page.keyboard.type('sir ');

    await page.setViewportSize({ width: 834, height: 1194 });
    await page.keyboard.type('vay');

    const row = fold(page, 'Subtitle corrections');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(heard).toBeVisible();
    await expect(heard).toBeFocused();
    await expect(heard).toHaveValue('sir vay');

    // Closing by hand still works.
    await row.tap();
    await expect(heard).toBeHidden();
    await expect(row).toBeFocused();
  });
});

test.describe('on a tablet in landscape', () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

  test('SideCards_FromTabletLandscape_ShouldBeOpenAsToday', async ({ mount, page }) => {
    await stubs(page);
    await mount(<AppRoutes />, route());

    for (const [index, name] of CARDS.entries()) {
      await expect(page.getByTestId(BODIES[index])).toBeVisible();
      await expect(fold(page, name)).toBeHidden();
      // The card's own heading is the only one.
      await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(1);
      await expect(page.getByTestId(BODIES[index]).getByRole('heading', { name })).toBeVisible();
    }
  });
});
