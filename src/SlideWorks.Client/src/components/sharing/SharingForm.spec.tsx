import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { sharingInsideParent, sharingWithTeams } from '../../test-support/fixtures/screens';
import { SharingDialogHarness } from '../../test-support/SharingDialogHarness';

const deckId = '7Kq2xYp9LmQa';

// Opens the deck dialog on a deck shared with a team, answering each PUT with `put`; returns the bodies sent.
async function stubSharingWithTeam(page: Page, put = { status: 200, json: {} as unknown }) {
  const puts: unknown[] = [];
  await page.route(`**/api/decks/${deckId}/sharing`, (route) => {
    const request = route.request();
    if (request.method() !== 'PUT') return route.fulfill({ json: sharingWithTeams });
    puts.push(request.postDataJSON());
    return route.fulfill(put);
  });
  return puts;
}

test('SharingForm_WhenTheDeckHasATeam_ShouldSendItOnSave', async ({ mount, page }) => {
  const puts = await stubSharingWithTeam(page, { status: 200, json: sharingWithTeams });
  await mount(<SharingDialogHarness deckId={deckId} />);
  await page.getByTestId('open-sharing').click();

  await page.getByLabel('Access for Payments platform').selectOption('write');
  await page.getByTestId('sharing-save').click();

  await expect(page.getByTestId('saved-level')).toHaveText('named');
  expect(puts).toEqual([
    expect.objectContaining({ teams: [{ id: 'grp_Pm4tQx8Vn2Ra', access: 'write' }] }),
  ]);
});

test('SharingForm_WhenTheLastTeamIsRemoved_ShouldSendNoTeams', async ({ mount, page }) => {
  const puts = await stubSharingWithTeam(page, { status: 200, json: sharingWithTeams });
  await mount(<SharingDialogHarness deckId={deckId} />);
  await page.getByTestId('open-sharing').click();

  await page.getByRole('button', { name: 'Remove Payments platform' }).click();
  await page.getByTestId('sharing-save').click();

  await expect(page.getByTestId('saved-level')).toHaveText('named');
  expect(puts).toEqual([expect.objectContaining({ teams: [] })]);
});

test('SharingForm_WhenTeamsAreRefused_ShouldSayItUnderTheFieldAndFocusIt', async ({
  mount,
  page,
}) => {
  const error = 'teams: no team directory is set up';
  await stubSharingWithTeam(page, { status: 400, json: { error } });
  await mount(<SharingDialogHarness deckId={deckId} />);
  await page.getByTestId('open-sharing').click();

  await page.getByTestId('sharing-save').click();

  await expect(page.getByTestId('sharing-error')).toHaveText('No team directory is set up');
  await expect(page.getByTestId('sharing-email-input')).toBeFocused();
  await expect(page.getByTestId('sharing-email-input')).toHaveAttribute(
    'aria-describedby',
    'sharing-people-error',
  );
});

test('SharingForm_WhenADeckWithTeamsIsInsideAnother_ShouldSayTeamsInTheNamedHint', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/decks/${deckId}/sharing`, (route) =>
    route.fulfill({ json: sharingInsideParent }),
  );
  await mount(<SharingDialogHarness deckId={deckId} />);
  await page.getByTestId('open-sharing').click();

  const named = page.getByTestId('sharing-level-named');
  await expect(named).toContainText('Only people and teams below');
  await expect(named).toContainText(
    'Only people and teams below, and whoever can open the deck it is inside',
  );
});
