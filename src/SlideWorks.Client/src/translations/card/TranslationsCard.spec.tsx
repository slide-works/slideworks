import { test, expect } from '@playwright/experimental-ct-react';
import { translationsSample } from '../../test-support/fixtures/translationsView';
import { stubTranslationsApi } from '../../test-support/stubTranslationsApi';
import { TranslationsCard } from './TranslationsCard';
import { TRANSLATIONS_CARD_TEST_IDS as IDS } from './testIds';
import type { TranslationsView } from './translationsView';

const DECK = 'deck-sw926';
const off: TranslationsView = { ...translationsSample, enabled: false };

test('off shows the switch and the two lines, and turning it on saves enabled true', async ({
  mount,
  page,
}) => {
  const api = await stubTranslationsApi(page, DECK, { view: off });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  const card = page.getByTestId(IDS.card);
  await expect(card.getByRole('switch', { name: 'Translations' })).not.toBeChecked();
  await expect(page.getByTestId(IDS.offNote)).toContainText(
    'Off. Guests see the slides in English only.',
  );
  await expect(page.getByTestId(IDS.offNote)).toContainText(
    'Turn it on here, or ask your agent to add translations. It will call set_translations.',
  );
  await expect(page.getByTestId(IDS.primary)).toHaveCount(0);
  await expect(page.getByTestId(IDS.row)).toHaveCount(0);
  await page.getByTestId(IDS.switch).click();
  await expect.poll(() => api.puts).toEqual([{ enabled: true }]);
});

test("on shows each language's count and pills from the sample", async ({ mount, page }) => {
  await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.switch)).toBeChecked();
  await expect(page.getByTestId(IDS.primary)).toHaveValue('en');
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByTestId(IDS.rowCount)).toHaveText(['24 of 24', '23 of 24', '23 of 24']);
  await expect(page.getByTestId(IDS.rowStatus)).toHaveText([
    'complete',
    '1 missing · slide 5',
    '1 out of date · slide 3',
  ]);
  await expect(page.getByTestId(IDS.row).first()).toContainText('Thai');
  await expect(page.getByRole('button', { name: 'Remove Thai' })).toBeVisible();
  await expect(page.getByText('Removing a language keeps its translations.')).toBeVisible();
});

test('a language with missing and out-of-date lines shows both pills, missing first', async ({
  mount,
  page,
}) => {
  const [th] = translationsSample.languages;
  const view: TranslationsView = {
    ...translationsSample,
    languages: [
      {
        ...th!,
        lines: 24,
        current: 20,
        missing: 2,
        stale: 2,
        missingSlides: [5, 6],
        staleSlides: [3, 4],
      },
    ],
  };
  await stubTranslationsApi(page, DECK, { view });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.rowStatus)).toHaveText([
    '2 missing · slides 5, 6',
    '2 out of date · slides 3, 4',
  ]);
});

test('changing the primary saves only the primary', async ({ mount, page }) => {
  const api = await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect.poll(() => api.puts).toEqual([{ primary: 'fr' }]);
});

test('adding a language saves the whole new list and offers only languages not in use', async ({
  mount,
  page,
}) => {
  const api = await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  const add = page.getByTestId(IDS.add);
  await expect(add).toBeVisible();
  const values = await add
    .locator('option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  expect(values[0]).toBe('');
  for (const used of ['en', 'th', 'ja', 'es']) expect(values).not.toContain(used);
  expect(values).toContain('fr');
  await expect(add.locator('option').first()).toHaveText('Add a language…');
  await add.selectOption('fr');
  await expect.poll(() => api.puts).toEqual([{ languages: ['th', 'ja', 'es', 'fr'] }]);
});

test('removing a language saves the list without it and returns focus to the add select', async ({
  mount,
  page,
}) => {
  const api = await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByRole('button', { name: 'Remove Japanese' }).click();
  await expect.poll(() => api.puts).toEqual([{ languages: ['th', 'es'] }]);
  await expect(page.getByTestId(IDS.add)).toBeFocused();
});

test("a refused save shows the server's message and keeps the view", async ({ mount, page }) => {
  await stubTranslationsApi(page, DECK, {
    failPut: { status: 400, message: "th can't be both the primary language and a translation" },
  });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect(page.getByTestId(IDS.error)).toHaveText(
    "th can't be both the primary language and a translation",
  );
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByTestId(IDS.primary)).toHaveValue('en');
});

test("any other failed save shows Couldn't save", async ({ mount, page }) => {
  await stubTranslationsApi(page, DECK, { failPut: { status: 500, message: 'Boom' } });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.switch).click();
  await expect(page.getByTestId(IDS.error)).toHaveText("Couldn't save. Try again.");
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
});

test('a failed read offers Retry, and Retry reads again', async ({ mount, page }) => {
  let reads = 0;
  const path = `/api/decks/${DECK}/translations`;
  await page.route(
    (url) => url.pathname === path,
    (route) => {
      reads += 1;
      return reads === 1
        ? route.fulfill({ status: 500, json: { error: 'Boom' } })
        : route.fulfill({ status: 200, json: translationsSample });
    },
  );
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.error)).toHaveText("Couldn't load translations. Try again.");
  await page.getByTestId(IDS.retry).click();
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  expect(reads).toBe(2);
});

test('a new revision reads again', async ({ mount, page }) => {
  const api = await stubTranslationsApi(page, DECK);
  const component = await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  api.setView({ ...translationsSample, languages: translationsSample.languages.slice(0, 1) });
  await component.update(<TranslationsCard deckId={DECK} revision={2} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(1);
});

test('Preview in lists each language and links to its preview URL in a new tab', async ({
  mount,
  page,
}) => {
  await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.preview).click();
  const items = page.getByTestId(IDS.previewItem);
  await expect(items).toHaveText(['ไทย', '日本語', 'Español']);
  for (const [index, language] of translationsSample.languages.entries()) {
    await expect(items.nth(index)).toHaveAttribute('href', language.previewUrl);
    await expect(items.nth(index)).toHaveAttribute('target', '_blank');
    await expect(items.nth(index)).toHaveAttribute('rel', 'noopener');
  }
  await expect(
    page.getByText(
      'This opens the player in that language. A missing or out-of-date line shows in English.',
    ),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(page.getByTestId(IDS.preview)).toBeFocused();
});

test('Preview in is not shown with no languages', async ({ mount, page }) => {
  await stubTranslationsApi(page, DECK, { view: { ...translationsSample, languages: [] } });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.primary)).toBeVisible();
  await expect(page.getByTestId(IDS.preview)).toHaveCount(0);
});

test('controls are disabled while a save is running', async ({ mount, page }) => {
  await stubTranslationsApi(page, DECK);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === `/api/decks/${DECK}/translations`,
    async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      await held;
      return route.fulfill({ status: 200, json: translationsSample });
    },
  );
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect(page.getByTestId(IDS.switch)).toBeDisabled();
  await expect(page.getByTestId(IDS.primary)).toBeDisabled();
  await expect(page.getByTestId(IDS.add)).toBeDisabled();
  await expect(page.getByTestId(IDS.rowRemove).first()).toBeDisabled();
  release();
  await expect(page.getByTestId(IDS.switch)).toBeEnabled();
});

test("an older read finishing after a save doesn't overwrite the save's answer", async ({
  mount,
  page,
}) => {
  const path = `/api/decks/${DECK}/translations`;
  const fromRead = { ...translationsSample, languages: translationsSample.languages.slice(0, 1) };
  const fromSave = { ...translationsSample, languages: translationsSample.languages.slice(0, 2) };
  let reads = 0;
  let puts = 0;
  let releaseRead: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (releaseRead = resolve));
  let answered = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() === 'PUT') {
        puts += 1;
        // The second save is refused, so its message shows once the client has processed every answer before it.
        return puts === 1
          ? route.fulfill({ status: 200, json: fromSave })
          : route.fulfill({ status: 400, json: { error: 'Second save refused' } });
      }
      reads += 1;
      if (reads === 1) return route.fulfill({ status: 200, json: translationsSample });
      await held;
      await route.fulfill({ status: 200, json: fromRead });
      answered = true;
    },
  );
  const component = await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await component.update(<TranslationsCard deckId={DECK} revision={2} />);
  await expect.poll(() => reads).toBe(2);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect(page.getByTestId(IDS.row)).toHaveCount(2);
  releaseRead();
  await expect.poll(() => answered).toBe(true);
  // Answers reach the client in the order they were sent, so once this later answer shows, the old read has been handled.
  await page.getByTestId(IDS.primary).selectOption('de');
  await expect(page.getByTestId(IDS.error)).toHaveText('Second save refused');
  await expect(page.getByTestId(IDS.row)).toHaveCount(2);
});

test("a save answering after a newer read doesn't overwrite that read, and the controls come back", async ({
  mount,
  page,
}) => {
  const path = `/api/decks/${DECK}/translations`;
  const fromSave = { ...translationsSample, languages: translationsSample.languages.slice(0, 2) };
  const newerRead = { ...translationsSample, languages: translationsSample.languages.slice(0, 1) };
  let reads = 0;
  let releaseSave: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (releaseSave = resolve));
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() === 'PUT') {
        await held;
        return route.fulfill({ status: 200, json: fromSave });
      }
      reads += 1;
      return route.fulfill({ status: 200, json: reads === 1 ? translationsSample : newerRead });
    },
  );
  const component = await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect(page.getByTestId(IDS.switch)).toBeDisabled();
  await component.update(<TranslationsCard deckId={DECK} revision={2} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(1);
  releaseSave();
  // Saving clears in the same step that decides the old answer is too old, so enabled means it has been handled.
  await expect(page.getByTestId(IDS.switch)).toBeEnabled();
  await expect(page.getByTestId(IDS.primary)).toBeEnabled();
  await expect(page.getByTestId(IDS.row)).toHaveCount(1);
});

test("a save finishing after the deck changed doesn't touch the new deck's view", async ({
  mount,
  page,
}) => {
  const other = 'deck-sw926-other';
  await stubTranslationsApi(page, DECK);
  await stubTranslationsApi(page, other, {
    view: { ...translationsSample, languages: translationsSample.languages.slice(0, 1) },
  });
  let releaseOld: () => void = () => undefined;
  const heldOld = new Promise<void>((resolve) => (releaseOld = resolve));
  let oldAnswered = false;
  await page.route(
    (url) => url.pathname === `/api/decks/${DECK}/translations`,
    async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      await heldOld;
      await route.fulfill({ status: 500, json: { error: 'Boom' } });
      oldAnswered = true;
    },
  );
  let releaseNew: () => void = () => undefined;
  const heldNew = new Promise<void>((resolve) => (releaseNew = resolve));
  let newRequested = false;
  await page.route(
    (url) => url.pathname === `/api/decks/${other}/translations`,
    async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      newRequested = true;
      await heldNew;
      return route.fulfill({
        status: 200,
        json: { ...translationsSample, languages: translationsSample.languages.slice(0, 1) },
      });
    },
  );
  const component = await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await component.update(<TranslationsCard deckId={other} revision={1} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(1);
  // The new deck starts with nothing saving, whatever the old deck's save is doing.
  await expect(page.getByTestId(IDS.switch)).toBeEnabled();
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect(page.getByTestId(IDS.switch)).toBeDisabled();
  await expect.poll(() => newRequested).toBe(true);
  releaseOld();
  await expect.poll(() => oldAnswered).toBe(true);
  // The new deck's answer follows the old one, so once the controls are back the old answer has been handled.
  releaseNew();
  await expect(page.getByTestId(IDS.switch)).toBeEnabled();
  await expect(page.getByTestId(IDS.row)).toHaveCount(1);
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
});

test("a failed removal returns focus to that row's Remove button", async ({ mount, page }) => {
  await stubTranslationsApi(page, DECK, { failPut: { status: 500, message: 'Boom' } });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByRole('button', { name: 'Remove Japanese' }).click();
  await expect(page.getByTestId(IDS.error)).toHaveText("Couldn't save. Try again.");
  await expect(page.getByRole('button', { name: 'Remove Japanese' })).toBeFocused();
});

test('a successful primary change returns focus to the primary select', async ({ mount, page }) => {
  const api = await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.primary).selectOption('fr');
  await expect.poll(() => api.puts).toEqual([{ primary: 'fr' }]);
  await expect(page.getByTestId(IDS.primary)).toBeEnabled();
  await expect(page.getByTestId(IDS.primary)).toBeFocused();
});

test('Retry that succeeds puts focus on the switch', async ({ mount, page }) => {
  let reads = 0;
  await page.route(
    (url) => url.pathname === `/api/decks/${DECK}/translations`,
    (route) => {
      reads += 1;
      return reads === 1
        ? route.fulfill({ status: 500, json: { error: 'Boom' } })
        : route.fulfill({ status: 200, json: translationsSample });
    },
  );
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.retry).click();
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByTestId(IDS.switch)).toBeFocused();
});

test('choosing a Preview in item closes the menu and returns focus to the button', async ({
  mount,
  page,
}) => {
  await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await page.getByTestId(IDS.preview).click();
  const popup = page.waitForEvent('popup');
  await page.getByTestId(IDS.previewItem).first().click();
  await (await popup).close();
  await expect(page.getByTestId(IDS.previewItem)).toHaveCount(0);
  await expect(page.getByTestId(IDS.preview)).toBeFocused();
});

test('screenshot: translations card off', async ({ mount, page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await stubTranslationsApi(page, DECK, { view: off });
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.offNote)).toBeVisible();
  await expect(page.getByTestId(IDS.card)).toHaveScreenshot('translations-card-off.png');
});

test('screenshot: translations card on', async ({ mount, page }) => {
  await page.setViewportSize({ width: 640, height: 600 });
  await stubTranslationsApi(page, DECK);
  await mount(<TranslationsCard deckId={DECK} revision={1} />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByTestId(IDS.card)).toHaveScreenshot('translations-card-on.png');
});
