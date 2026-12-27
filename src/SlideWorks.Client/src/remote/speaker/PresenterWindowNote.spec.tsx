import { test, expect } from '@playwright/experimental-ct-react';
import { expectTouchSize, PHONE } from '../../test-support/phone';
import { PresenterWindowNoteHarness } from './PresenterWindowNoteHarness';

test.use(PHONE);

test('PresenterWindowNote_WhenSentFromThePresenterWindow_ShouldLinkBackToIt', async ({
  mount,
  page,
}) => {
  await mount(<PresenterWindowNoteHarness />);
  await page.getByRole('button', { name: 'From the presenter window' }).click();
  const note = page.getByTestId('presenter-window-note');
  const link = note.getByRole('link', { name: 'Open the presenter window instead' });

  await expect(note).toContainText('This is the phone remote.');
  await expectTouchSize(link);
  await expectTouchSize(note.getByRole('button', { name: 'Close' }));
  await link.click();
  await expect(page.getByTestId('location')).toHaveText('/decks/deck1/present?window=1');
});

test('PresenterWindowNote_WhenOpenedAnotherWay_ShouldNotShow', async ({ mount, page }) => {
  await mount(<PresenterWindowNoteHarness />);
  await page.getByRole('button', { name: 'Without' }).click();

  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
  await expect(page.getByTestId('presenter-window-note')).toHaveCount(0);
});

test('PresenterWindowNote_WhenClosed_ShouldNotComeBackOnReload', async ({ mount, page }) => {
  await mount(<PresenterWindowNoteHarness />);
  await page.getByRole('button', { name: 'From the presenter window' }).click();
  const note = page.getByTestId('presenter-window-note');

  // Until it is closed, a reload keeps it.
  await page.reload();
  await mount(<PresenterWindowNoteHarness />);
  await expect(note).toBeVisible();

  await note.getByRole('button', { name: 'Close' }).click();
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();

  await page.reload();
  await mount(<PresenterWindowNoteHarness />);
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
  await expect(note).toHaveCount(0);
});
