import { test, expect } from '@playwright/experimental-ct-react';
import { FeedbackThreadList } from './FeedbackThreadList';
import {
  FEEDBACK_LIST_TEST_IDS as IDS,
  FEEDBACK_NEW_COMPOSER_TEST_IDS,
  feedbackThreadRowTestId,
} from './testIds';
import type { FeedbackThread } from './useFeedback';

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

function list(props: Partial<Parameters<typeof FeedbackThreadList>[0]> = {}) {
  const { threads = [], canEdit = false, onCreate, onReply, onApprove, onReject, onReopen } = props;
  return (
    <FeedbackThreadList
      threads={threads}
      canEdit={canEdit}
      onCreate={onCreate ?? (() => undefined)}
      onReply={onReply ?? (() => undefined)}
      onApprove={onApprove ?? (() => undefined)}
      onReject={onReject ?? (() => undefined)}
      onReopen={onReopen ?? (() => undefined)}
    />
  );
}

test('FeedbackThreadList_WhenThereAreNoThreads_ShouldShowTheEmptyState', async ({
  mount,
  page,
}) => {
  await mount(list());
  await expect(page.getByTestId(IDS.empty)).toHaveText('No feedback yet.');
  await expect(page.getByTestId(IDS.rows)).toHaveCount(0);
});

test('FeedbackThreadList_WhenThreadsExist_ShouldRenderOneRowEach', async ({ mount, page }) => {
  await mount(list({ threads: [thread({ id: 'fb-1' }), thread({ id: 'fb-2' })] }));
  await expect(page.getByTestId(IDS.empty)).toHaveCount(0);
  await expect(page.getByTestId(feedbackThreadRowTestId('fb-1'))).toBeVisible();
  await expect(page.getByTestId(feedbackThreadRowTestId('fb-2'))).toBeVisible();
});

test('FeedbackThreadList_WhenPosted_ShouldCallOnCreateWithTheTypedBody', async ({
  mount,
  page,
}) => {
  const created: string[] = [];
  await mount(list({ onCreate: (body) => created.push(body) }));
  await page.getByTestId(FEEDBACK_NEW_COMPOSER_TEST_IDS.field).fill('New top-level comment');
  await page.getByTestId(FEEDBACK_NEW_COMPOSER_TEST_IDS.submit).click();
  expect(created).toEqual(['New top-level comment']);
});

test('FeedbackThreadList_AtTwoHundredPercentZoom_ShouldKeepEveryControlVisibleAndUsable', async ({
  mount,
  page,
}) => {
  // Chromium headless has no real page-zoom control; halving the viewport the component was mounted into gives
  // the same effective layout width as zooming a full browser window to 200% (SW-1922).
  await page.setViewportSize({ width: 640, height: 360 });
  await mount(
    list({
      threads: [
        thread({ id: 'fb-1', approvalStatus: 'pending' }),
        thread({ id: 'fb-2', resolved: true }),
      ],
      canEdit: true,
    }),
  );
  for (const id of [
    feedbackThreadRowTestId('fb-1'),
    feedbackThreadRowTestId('fb-2'),
    FEEDBACK_NEW_COMPOSER_TEST_IDS.field,
    FEEDBACK_NEW_COMPOSER_TEST_IDS.submit,
  ]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
});
