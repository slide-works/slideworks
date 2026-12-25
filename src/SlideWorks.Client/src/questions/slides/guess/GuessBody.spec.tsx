import { test, expect } from '@playwright/experimental-ct-react';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { slide } from '../releaseTwoSlide.helpers';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

test('guess draws its kicker, its question and an empty body', async ({ mount, page }) => {
  await mount(slide('guess', LAYOUT_SLOTS.guess));

  await expect(page.getByTestId(IDS.kicker)).toHaveText('Guess the number');
  await expect(page.getByTestId(IDS.question)).toHaveText(LAYOUT_SLOTS.guess.question);
  await expect(page.locator('.sw-body')).toBeEmpty();
});
