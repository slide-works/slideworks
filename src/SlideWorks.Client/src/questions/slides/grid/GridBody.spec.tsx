import { test, expect } from '@playwright/experimental-ct-react';
import { fitFixture } from '../../../test-support/fixtures/fitFixtures';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { overflows, slide } from '../releaseTwoSlide.helpers';
import { QUESTION_SLIDE_TEST_IDS as IDS } from '../testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

test('grid draws its kicker, question, axes and ideas', async ({ mount, page }) => {
  const slots = LAYOUT_SLOTS.grid;
  await mount(slide('grid', slots));

  await expect(page.getByTestId(IDS.question)).toHaveText(slots.question);
  for (const text of [...slots.items, ...slots.x, ...slots.y]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.getByTestId(IDS.kicker)).toHaveText('2×2 grid');
});

test('grid at its fullest stays inside the body', async ({ mount, page }) => {
  await mount(slide('grid', fitFixture('gridEight').slots));

  await expect(page.locator('li')).toHaveCount(8);
  expect(await overflows(page)).toBe(0);
});
