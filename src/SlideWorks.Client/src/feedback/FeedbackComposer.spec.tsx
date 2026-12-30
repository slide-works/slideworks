import { test, expect } from '@playwright/experimental-ct-react';
import { FeedbackComposer } from './FeedbackComposer';

const FIELD = 'feedback-composer-test-field';
const SUBMIT = 'feedback-composer-test-submit';

function composer(onSubmit: (body: string) => void) {
  return (
    <FeedbackComposer
      placeholder="What would you change on this slide?"
      submitLabel="Add feedback"
      fieldTestId={FIELD}
      submitTestId={SUBMIT}
      onSubmit={onSubmit}
    />
  );
}

test('FeedbackComposer_WhenEmpty_ShouldDisableSubmit', async ({ mount, page }) => {
  await mount(composer(() => undefined));
  await expect(page.getByTestId(FIELD)).toHaveAttribute(
    'placeholder',
    'What would you change on this slide?',
  );
  await expect(page.getByTestId(SUBMIT)).toBeDisabled();

  await page.getByTestId(FIELD).fill('  ');
  await expect(page.getByTestId(SUBMIT)).toBeDisabled();

  await page.getByTestId(FIELD).fill('A real comment');
  await expect(page.getByTestId(SUBMIT)).toBeEnabled();
});

test('FeedbackComposer_WhenPosted_ShouldCallOnSubmitWithTheTrimmedBodyAndClearTheField', async ({
  mount,
  page,
}) => {
  const posted: string[] = [];
  await mount(composer((body) => posted.push(body)));

  await page.getByTestId(FIELD).fill('  Please shorten this slide.  ');
  await page.getByTestId(SUBMIT).click();

  expect(posted).toEqual(['Please shorten this slide.']);
  await expect(page.getByTestId(FIELD)).toHaveValue('');
  await expect(page.getByTestId(SUBMIT)).toBeDisabled();
});

test('FeedbackComposer_WhenTabbingFromTheField_ShouldMoveToSubmit', async ({ mount, page }) => {
  await mount(composer(() => undefined));
  // Tab order only reaches the submit button once it's enabled - a disabled button is skipped.
  await page.getByTestId(FIELD).fill('A real comment');
  await page.getByTestId(FIELD).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId(SUBMIT)).toBeFocused();
});
