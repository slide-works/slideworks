import { test, expect } from '@playwright/experimental-ct-react';
import { deckPage } from '../../test-support/fixtures/screens';
import { SlideDetails } from './SlideDetails';

const slide = deckPage.slides[0];
const FEEDBACK_STUB = <div data-testid="feedback-stub">Feedback stub</div>;

test('SlideDetails_WhenCanComment_ShouldShowNotesTabActiveByDefaultAndFeedbackBehindTab', async ({
  mount,
  page,
}) => {
  await mount(<SlideDetails slide={slide} findings={[]} canComment feedback={FEEDBACK_STUB} />);
  await expect(page.getByTestId('selected-notes')).toBeVisible();
  await expect(page.getByTestId('feedback-stub')).toHaveCount(0);
  await expect(page.getByTestId('slide-details-tab-notes')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('slide-details-tab-feedback')).toHaveAttribute(
    'aria-selected',
    'false',
  );

  await page.getByTestId('slide-details-tab-feedback').click();
  await expect(page.getByTestId('feedback-stub')).toBeVisible();
  await expect(page.getByTestId('selected-notes')).toHaveCount(0);
});

test('SlideDetails_WhenCanCommentIsFalse_ShouldHideFeedback', async ({ mount, page }) => {
  await mount(
    <SlideDetails slide={slide} findings={[]} canComment={false} feedback={FEEDBACK_STUB} />,
  );
  await expect(page.getByTestId('feedback-stub')).toHaveCount(0);
});

test('SlideDetails_WithNoFeedbackProp_ShouldStillRenderNotesAndChecks', async ({ mount, page }) => {
  await mount(<SlideDetails slide={slide} findings={[]} canComment />);
  await expect(page.getByTestId('selected-notes')).toBeVisible();
  await expect(page.getByTestId('selected-layout')).toHaveText(slide.layout);
});

test('SlideDetails_WhenFeedbackTabIsSelected_ShouldShowFeedbackAndHideNotes', async ({
  mount,
  page,
}) => {
  await mount(
    <SlideDetails
      slide={slide}
      findings={[]}
      canComment
      openFeedbackCount={2}
      feedback={FEEDBACK_STUB}
    />,
  );
  await page.getByTestId('slide-details-tab-feedback').click();
  await expect(page.getByTestId('feedback-stub')).toBeVisible();
  await expect(page.getByTestId('selected-notes')).toHaveCount(0);
});

test('SlideDetails_WhenOpenFeedbackCountIsPositive_ShouldShowBadge', async ({ mount, page }) => {
  await mount(
    <SlideDetails
      slide={slide}
      findings={[]}
      canComment
      openFeedbackCount={3}
      feedback={FEEDBACK_STUB}
    />,
  );
  await expect(page.getByTestId('slide-details-feedback-count')).toHaveText('3');
});
