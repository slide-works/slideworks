import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import {
  FEEDBACK_NEW_COMPOSER_TEST_IDS,
  feedbackThreadApproveTestId,
  feedbackThreadRejectTestId,
  feedbackThreadReopenTestId,
  feedbackThreadReplyTestId,
  feedbackThreadRowTestId,
  feedbackReplyComposerTestIds,
} from '../feedback/testIds';
import type { FeedbackThread, FeedbackSlideThreads } from '../feedback/useFeedback';
import { FeedbackPanelHarness } from '../test-support/FeedbackPanelHarness';

// SW-2088: the viewer panel's own wrapper logic — which slide's threads it shows, that canEdit is always false (a
// viewer never gets approve/reject, D2), and that posting, replying and reopening each call through to the shared
// components unchanged. The shared components' own visuals and states are covered by their own CT specs
// (src/feedback/*.spec.tsx); this never re-tests those.

const DECK = 'deck-sw2088-viewer';
const PATH = `/api/decks/${DECK}/feedback`;

function thread(overrides: Partial<FeedbackThread> = {}): FeedbackThread {
  return {
    id: 'fb-1',
    authorName: 'Riley',
    byAgent: false,
    isMe: false,
    body: 'The chart on this slide is hard to read.',
    approvalStatus: 'approved',
    rejectionReason: null,
    resolved: false,
    atLabel: '2 days ago',
    replies: [],
    ...overrides,
  };
}

type Call = { method: string; body: unknown };

// Serves the feedback GET with `slides` and records every write this test's component makes to the feedback routes.
async function stubFeedback(page: Page, slides: FeedbackSlideThreads[]): Promise<Call[]> {
  const calls: Call[] = [];
  await page.route(`**${PATH}`, (route) => {
    const method = route.request().method();
    if (method === 'GET') return route.fulfill({ json: { slides } });
    calls.push({ method, body: route.request().postDataJSON() as unknown });
    return route.fulfill({ json: {} });
  });
  await page.route(`**${PATH}/**`, (route) => {
    calls.push({
      method: route.request().method(),
      body: route.request().postDataJSON() as unknown,
    });
    return route.fulfill({ json: {} });
  });
  return calls;
}

test('FeedbackPanel_WhenMultipleSlidesHaveThreads_ShouldShowOnlyTheCurrentSlides', async ({
  mount,
  page,
}) => {
  await stubFeedback(page, [
    { slide: 1, threads: [thread({ id: 'fb-slide-1' })] },
    { slide: 2, threads: [thread({ id: 'fb-slide-2' })] },
  ]);

  await mount(<FeedbackPanelHarness deckId={DECK} slide={2} />);

  await expect(page.getByTestId(feedbackThreadRowTestId('fb-slide-2'))).toBeVisible();
  await expect(page.getByTestId(feedbackThreadRowTestId('fb-slide-1'))).toHaveCount(0);
});

test('FeedbackPanel_WhenASlideHasNoThreads_ShouldShowTheEmptyState', async ({ mount, page }) => {
  await stubFeedback(page, [{ slide: 1, threads: [thread()] }]);

  await mount(<FeedbackPanelHarness deckId={DECK} slide={5} />);

  await expect(page.getByTestId('feedback-list-empty')).toHaveText('No feedback yet.');
});

test('FeedbackPanel_WhenPosted_ShouldCreateOnTheCurrentSlide', async ({ mount, page }) => {
  const calls = await stubFeedback(page, []);

  await mount(<FeedbackPanelHarness deckId={DECK} slide={7} />);
  await page.getByTestId(FEEDBACK_NEW_COMPOSER_TEST_IDS.field).fill('Please clarify this point');
  await page.getByTestId(FEEDBACK_NEW_COMPOSER_TEST_IDS.submit).click();

  await expect
    .poll(() => calls.filter((c) => c.method === 'POST'))
    .toEqual([{ method: 'POST', body: { slide: 7, body: 'Please clarify this point' } }]);
});

test('FeedbackPanel_WhenReplying_ShouldReplyThroughTheSharedComposer', async ({ mount, page }) => {
  const calls = await stubFeedback(page, [{ slide: 1, threads: [thread({ id: 'fb-1' })] }]);
  const reply = feedbackReplyComposerTestIds('fb-1');

  await mount(<FeedbackPanelHarness deckId={DECK} slide={1} />);
  await page.getByTestId(feedbackThreadReplyTestId('fb-1')).click();
  await page.getByTestId(reply.field).fill('Thanks, will fix');
  await page.getByTestId(reply.submit).click();

  await expect
    .poll(() => calls.filter((c) => c.method === 'POST'))
    .toEqual([{ method: 'POST', body: { body: 'Thanks, will fix' } }]);
});

test('FeedbackPanel_ShouldNeverShowApproveOrReject_EvenOnAPendingThread', async ({
  mount,
  page,
}) => {
  await stubFeedback(page, [
    { slide: 1, threads: [thread({ id: 'fb-1', approvalStatus: 'pending' })] },
  ]);

  await mount(<FeedbackPanelHarness deckId={DECK} slide={1} />);

  await expect(page.getByTestId(feedbackThreadRowTestId('fb-1'))).toBeVisible();
  await expect(page.getByTestId(feedbackThreadApproveTestId('fb-1'))).toHaveCount(0);
  await expect(page.getByTestId(feedbackThreadRejectTestId('fb-1'))).toHaveCount(0);
});

test('FeedbackPanel_WhenResolved_ShouldStillLetAnyoneReopen', async ({ mount, page }) => {
  const calls = await stubFeedback(page, [
    { slide: 1, threads: [thread({ id: 'fb-1', resolved: true })] },
  ]);

  await mount(<FeedbackPanelHarness deckId={DECK} slide={1} />);
  await page.getByTestId(feedbackThreadReopenTestId('fb-1')).click();

  await expect.poll(() => calls.filter((c) => c.method === 'POST')).toHaveLength(1);
});
