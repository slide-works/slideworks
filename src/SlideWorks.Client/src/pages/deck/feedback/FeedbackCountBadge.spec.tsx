import { test, expect } from '@playwright/experimental-ct-react';
import { FeedbackCountBadge } from './FeedbackCountBadge';

test('FeedbackCountBadge_WhenCountIsZero_ShouldRenderNothing', async ({ mount, page }) => {
  await mount(<FeedbackCountBadge slide={1} count={0} />);
  await expect(page.getByTestId('feedback-count-badge')).toHaveCount(0);
});

test('FeedbackCountBadge_WhenThereIsOneOpenComment_ShouldShowSingularLabel', async ({
  mount,
  page,
}) => {
  await mount(<FeedbackCountBadge slide={4} count={1} />);
  const badge = page.getByTestId('feedback-count-badge');
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveAttribute('aria-label', 'Slide 4: 1 open comment');
  await expect(badge).toHaveAttribute('title', '1 open comment');
});

test('FeedbackCountBadge_WhenThereAreSeveralOpenComments_ShouldShowThePluralCount', async ({
  mount,
  page,
}) => {
  await mount(<FeedbackCountBadge slide={2} count={3} />);
  const badge = page.getByTestId('feedback-count-badge');
  await expect(badge).toHaveText('3');
  await expect(badge).toHaveAttribute('aria-label', 'Slide 2: 3 open comments');
});

test('FeedbackCountBadge_WhenSomeNeedApproval_ShouldSaySo', async ({ mount, page }) => {
  await mount(<FeedbackCountBadge slide={2} count={3} waiting={1} />);
  await expect(page.getByTestId('feedback-count-badge')).toHaveAttribute(
    'aria-label',
    'Slide 2: 3 open comments, 1 needs your approval',
  );
});
