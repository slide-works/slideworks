import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { settle } from '../test-support/gate';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { deckPage, me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';

const view = presenterView();
const deckId = view.id;

// The presenter window with the given talk length, and every PUT of a new one, answered with status.
async function openPresenter(page: Page, talkMinutes: number | null, status = 204) {
  const state = presentationState({ talkMinutes, timer: { state: 'paused', elapsedMs: 760000 } });
  const hub = await stubDeckHub(page, { presentation: { state } });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const saved: unknown[] = [];
  await page.route(`**/api/decks/${deckId}/talk-length`, (route) => {
    saved.push(route.request().postDataJSON());
    return route.fulfill({
      status,
      json: status === 204 ? undefined : { error: 'Deck not found' },
    });
  });
  return { hub, saved, state };
}

const trigger = (page: Page) => page.getByTestId('talk-length');
const input = (page: Page) => page.getByTestId('talk-length-minutes');
const dialog = (page: Page) => page.getByTestId('talk-length-dialog');

test('TalkLength_WhenNoLength_ShouldSetOneFromTheTimer', async ({ mount, page }) => {
  const { hub, saved, state } = await openPresenter(page, null);
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });
  await expect(trigger(page)).toHaveText('Set length');

  await trigger(page).click();
  await expect(input(page)).toBeFocused();
  await expect(page.getByTestId('talk-length-clear')).toHaveCount(0);

  // Out of the allowed range or not a whole number: said here, nothing sent.
  for (const bad of ['0', '601', '1.5', '']) {
    await input(page).fill(bad);
    await page.getByTestId('talk-length-save').click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Enter a whole number from 1 to 600.');
  }
  expect(saved).toEqual([]);

  // The talk's keys stay quiet behind the dialog.
  await dialog(page).getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('b');
  await settle(page, 300);
  expect(hub.updates).toEqual([]);

  await input(page).fill('600');
  await input(page).press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  expect(saved).toEqual([{ minutes: 600 }]);

  // The new length arrives as the presentation's state, as an agent's does.
  hub.pushState({ ...state, seq: undefined, talkMinutes: 45 });
  await expect(page.getByTestId('presenter-time-left')).toHaveText('32:20 left of 45:00');
});

test('TalkLength_WhenChangedMidTalk_ShouldSaveOrRemoveIt', async ({ mount, page }) => {
  const { saved } = await openPresenter(page, 30);
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });
  await expect(trigger(page)).toHaveAccessibleName('Change the talk length, 30:00');

  await trigger(page).click();
  await expect(input(page)).toHaveValue('30');
  await input(page).fill('1');
  await page.getByTestId('talk-length-save').click();
  await expect(dialog(page)).toHaveCount(0);

  await trigger(page).click();
  await page.getByTestId('talk-length-clear').click();
  await expect(dialog(page)).toHaveCount(0);
  expect(saved).toEqual([{ minutes: 1 }, { minutes: null }]);
});

test('TalkLength_WhenTheSaveIsRefused_ShouldSayWhyAndStayOpen', async ({ mount, page }) => {
  await openPresenter(page, 30, 404);
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });

  await trigger(page).click();
  await page.getByTestId('talk-length-save').click();

  await expect(dialog(page).getByRole('alert')).toHaveText(
    "Couldn't save the talk length. You may not be able to change this deck any more.",
  );
  await expect(page.getByTestId('talk-length-save')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test('TalkLength_WhenOnTheDeckPage_ShouldShowAndSetIt', async ({ mount, page }) => {
  await stubDeckHub(page);
  let minutes: number | null = 30;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**/api/decks/${deckPage.id}`, (route) =>
    route.fulfill({ json: { ...deckPage, talkMinutes: minutes } }),
  );
  await page.route(`**/api/decks/${deckPage.id}/talk-length`, (route) => {
    minutes = (route.request().postDataJSON() as { minutes: number | null }).minutes;
    return route.fulfill({ status: 204 });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckPage.id}` } });
  await expect(trigger(page)).toHaveText('30 min talk');

  await trigger(page).click();
  await page.getByTestId('talk-length-clear').click();
  await expect(trigger(page)).toHaveText('Set talk length');

  await trigger(page).click();
  await input(page).fill('20');
  await input(page).press('Enter');
  await expect(trigger(page)).toHaveText('20 min talk');
});
