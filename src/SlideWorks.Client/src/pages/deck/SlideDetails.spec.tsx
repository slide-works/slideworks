import { test, expect } from '@playwright/experimental-ct-react';
import { deckPage } from '../../test-support/fixtures/screens';
import { SlideDetails } from './SlideDetails';

const slide = deckPage.slides[0];
const FEEDBACK_STUB = <div data-testid="feedback-stub">Feedback stub</div>;

test('SlideDetails_WhenCanComment_ShouldRenderFeedbackUnderTheSpeakerNotes', async ({
  mount,
  page,
}) => {
  await mount(<SlideDetails slide={slide} findings={[]} canComment feedback={FEEDBACK_STUB} />);
  const notes = page.getByTestId('selected-notes');
  const feedback = page.getByTestId('feedback-stub');
  await expect(feedback).toBeVisible();

  // The feedback stub comes after the speaker notes in the DOM, so it draws under them.
  const order = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[data-testid]'));
    return all
      .map((el) => el.getAttribute('data-testid'))
      .filter((id): id is string => id === 'selected-notes' || id === 'feedback-stub');
  });
  expect(order).toEqual(['selected-notes', 'feedback-stub']);
  void notes;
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
