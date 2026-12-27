import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { me } from '../test-support/fixtures/screens';
import { layoutReview, templateEditor } from '../test-support/fixtures/templates';
import {
  PHONE,
  SMALL_PHONE,
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
} from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { stubTemplateAssets } from '../test-support/stubTemplateAssets';
import { stubTemplatesApi } from '../test-support/stubTemplatesApi';
import { StandInReview } from './LayoutReviewPage.fixtures';
import { REVIEW_TEST_IDS, reviewRenderTestId } from './review/testIds';

test.use(PHONE);

const route = {
  hooksConfig: { route: `/templates/${templateEditor.id}/layouts/${layoutReview.name}` },
};
const OVERFLOW = Array.from({ length: 23 }, (_, i) => `bar ${i} at x 200–1850, y 300–400`);
const CONTRAST = ['Quiet note 3.2:1, needs 4.5'];
const SENTENCE =
  '23 items leave the safe area. 1 text did not pass the contrast check. Approve is off until they are fixed.';
const approve = (page: Page) => page.getByRole('button', { name: 'Approve layout bar-chart' });

async function stub(page: Page) {
  await stubApi(page, { '/api/me': { json: me } });
  await stubTemplatesApi(page);
  await stubTemplateAssets(page, templateEditor.id);
}

test('LayoutReview_WithManyReasons_ShouldShowTheFirstSlideWithoutScrolling', async ({
  mount,
  page,
}) => {
  await stub(page);
  await mount(<StandInReview overflow={OVERFLOW} contrast={CONTRAST} />, route);
  const summary = page.getByText('24 things to fix before you can approve');
  await expect(summary).toBeVisible();
  await fontsLoaded(page);

  await expect(page.getByText('This page is easier to use on a computer.')).toBeVisible();
  const slide = (await page.getByTestId(reviewRenderTestId('sample')).boundingBox())!;
  // The app's header, which this stand-in page does not draw, takes some 72 px.
  expect(slide.y + slide.height).toBeLessThanOrEqual(740 - 72);
  expect((await summary.boundingBox())!.y).toBeLessThan(slide.y);
  await expectTouchSize(summary);
  await expect(approve(page)).toHaveAccessibleDescription(
    `${SENTENCE} 24 things to fix before you can approve`,
  );
});

test('LayoutReview_WhenTheReasonsAreOpened_ShouldListThemAll', async ({ mount, page }) => {
  await stub(page);
  await mount(<StandInReview overflow={OVERFLOW} contrast={CONTRAST} />, route);
  const reasons = page.getByTestId(REVIEW_TEST_IDS.approveReason);
  const items = reasons.locator('li');
  await expect(items).toHaveCount(24);
  await expect(items.first()).toBeHidden();

  await page.getByText('24 things to fix before you can approve').tap();

  for (const item of [...OVERFLOW, ...CONTRAST])
    await expect(reasons.getByText(item, { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('LayoutReview_WithThreeReasons_ShouldShowThemAsToday', async ({ mount, page }) => {
  await stub(page);
  await mount(<StandInReview overflow={OVERFLOW.slice(0, 2)} contrast={CONTRAST} />, route);

  await expect(
    page.getByText(
      '2 items leave the safe area. 1 text did not pass the contrast check. Approve is off until they are fixed.',
    ),
  ).toBeVisible();
  for (const item of [...OVERFLOW.slice(0, 2), ...CONTRAST])
    await expect(page.getByText(item, { exact: true })).toBeVisible();
  await expect(page.getByRole('group')).toHaveCount(0);
});

test.describe('on the narrowest screen at 200% text', () => {
  test.use(SMALL_PHONE);

  test('the layout review page fits, with its reasons open', async ({ mount, page }) => {
    await stub(page);
    await mount(<StandInReview overflow={OVERFLOW} contrast={CONTRAST} />, route);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await page.getByText('24 things to fix before you can approve').tap();
    await expectNoSidewaysScroll(page);
  });
});
