import { test, expect } from '@playwright/experimental-ct-react';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
  PHONE,
} from '../../test-support/phone';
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

for (const width of [320, 360]) {
  test(`PresenterWindowNote_At${width}Px_ShouldBeAsLowAsItsCloseButtonAllows`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 568 });
    await mount(<PresenterWindowNoteHarness />);
    await page.getByRole('button', { name: 'From the presenter window' }).click();
    const note = page.getByTestId('presenter-window-note');
    const link = note.getByRole('link', { name: 'Open the presenter window instead' });
    await fontsLoaded(page);

    // A 44 px button and the note's border.
    expect((await note.boundingBox())!.height).toBeLessThanOrEqual(46);
    await expectTouchSize(link);
    await expectTouchSize(note.getByRole('button', { name: 'Close' }));
    await expectNoSidewaysScroll(page);
    // The words stay clear of each other: the link's reach over the sentence does not move its text onto it.
    const sentence = (await note.getByText('This is the phone remote.').boundingBox())!;
    const words = await link.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().top;
    });
    expect(words).toBeGreaterThanOrEqual(sentence.y + sentence.height - 1);
    // A tap on the link reaches it, over its whole height.
    const box = (await link.boundingBox())!;
    for (const y of [box.y + 2, box.y + box.height - 2])
      expect(
        await link.evaluate(
          (el, point) => el.contains(document.elementFromPoint(point.x, point.y)),
          { x: box.x + box.width / 2, y },
        ),
      ).toBe(true);
  });
}
