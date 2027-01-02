import { test, expect } from '@playwright/experimental-ct-react';
import { FeedbackThreadRow } from './FeedbackThreadRow';
import {
  feedbackReplyApproveTestId,
  feedbackReplyComposerTestIds,
  feedbackReplyRejectTestId,
  feedbackReplyStatusTestId,
  feedbackThreadApproveTestId,
  feedbackThreadRejectCancelTestId,
  feedbackThreadRejectConfirmTestId,
  feedbackThreadRejectReasonTestId,
  feedbackThreadRejectTestId,
  feedbackThreadReopenTestId,
  feedbackThreadReplyTestId,
  feedbackThreadStatusTestId,
} from './testIds';
import type { FeedbackReply, FeedbackThread } from './useFeedback';

const THREAD_ID = 'fb-1';

function thread(overrides: Partial<FeedbackThread> = {}): FeedbackThread {
  return {
    id: THREAD_ID,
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

function row(
  props: Partial<Omit<Parameters<typeof FeedbackThreadRow>[0], 'thread'>> & {
    thread?: FeedbackThread;
  } = {},
) {
  const { thread: given, canEdit = false, onReply, onApprove, onReject, onReopen } = props;
  return (
    <FeedbackThreadRow
      thread={given ?? thread()}
      canEdit={canEdit}
      onReply={onReply ?? (() => undefined)}
      onApprove={onApprove ?? (() => undefined)}
      onReject={onReject ?? (() => undefined)}
      onReopen={onReopen ?? (() => undefined)}
    />
  );
}

test('FeedbackThreadRow_WhenPendingAndNotCanEdit_ShouldShowWaitingWithNoApproveOrReject', async ({
  mount,
  page,
}) => {
  await mount(row({ thread: thread({ approvalStatus: 'pending' }), canEdit: false }));
  await expect(page.getByTestId(feedbackThreadStatusTestId(THREAD_ID))).toContainText(
    'Waiting for approval',
  );
  await expect(page.getByTestId(feedbackThreadApproveTestId(THREAD_ID))).toHaveCount(0);
  await expect(page.getByTestId(feedbackThreadRejectTestId(THREAD_ID))).toHaveCount(0);
});

test('FeedbackThreadRow_WhenPendingAndCanEdit_ShouldShowApproveAndReject', async ({
  mount,
  page,
}) => {
  const approved: string[] = [];
  await mount(
    row({
      thread: thread({ approvalStatus: 'pending' }),
      canEdit: true,
      onApprove: (id) => approved.push(id),
    }),
  );
  await expect(page.getByTestId(feedbackThreadApproveTestId(THREAD_ID))).toBeVisible();
  await page.getByTestId(feedbackThreadApproveTestId(THREAD_ID)).click();
  expect(approved).toEqual([THREAD_ID]);
});

test('FeedbackThreadRow_WhenRejectIsPressed_ShouldOpenAReasonFieldAndSendItOnConfirm', async ({
  mount,
  page,
}) => {
  const rejected: { id: string; reason: string | undefined }[] = [];
  await mount(
    row({
      thread: thread({ approvalStatus: 'pending' }),
      canEdit: true,
      onReject: (id, reason) => rejected.push({ id, reason }),
    }),
  );
  await page.getByTestId(feedbackThreadRejectTestId(THREAD_ID)).click();
  const reasonField = page.getByTestId(feedbackThreadRejectReasonTestId(THREAD_ID));
  await expect(reasonField).toBeVisible();

  await reasonField.fill('Already covered on the next slide');
  await page.getByTestId(feedbackThreadRejectConfirmTestId(THREAD_ID)).click();

  expect(rejected).toEqual([{ id: THREAD_ID, reason: 'Already covered on the next slide' }]);
});

test('FeedbackThreadRow_WhenRejectIsCancelled_ShouldCloseTheReasonFieldWithoutRejecting', async ({
  mount,
  page,
}) => {
  const rejected: unknown[] = [];
  await mount(
    row({
      thread: thread({ approvalStatus: 'pending' }),
      canEdit: true,
      onReject: (...args) => rejected.push(args),
    }),
  );
  await page.getByTestId(feedbackThreadRejectTestId(THREAD_ID)).click();
  await page.getByTestId(feedbackThreadRejectReasonTestId(THREAD_ID)).fill('x');
  await page.getByTestId(feedbackThreadRejectCancelTestId(THREAD_ID)).click();

  expect(rejected).toEqual([]);
  await expect(page.getByTestId(feedbackThreadRejectTestId(THREAD_ID))).toBeVisible();
});

test('FeedbackThreadRow_WhenRejected_ShouldShowNotTakenWithTheReason', async ({ mount, page }) => {
  await mount(
    row({ thread: thread({ approvalStatus: 'rejected', rejectionReason: 'Out of scope' }) }),
  );
  await expect(page.getByTestId(feedbackThreadStatusTestId(THREAD_ID))).toHaveText(
    'Not taken: Out of scope',
  );
});

test('FeedbackThreadRow_WhenRejectedWithNoReason_ShouldShowNotTakenAlone', async ({
  mount,
  page,
}) => {
  await mount(row({ thread: thread({ approvalStatus: 'rejected', rejectionReason: null }) }));
  await expect(page.getByTestId(feedbackThreadStatusTestId(THREAD_ID))).toHaveText('Not taken');
});

test('FeedbackThreadRow_WhenResolved_ShouldShowTheMutedResolvedTagAndAReopenAction', async ({
  mount,
  page,
}) => {
  const reopened: string[] = [];
  // Not an editor: Reopen is still offered, per D5 ("anyone who can comment may reopen it").
  await mount(
    row({
      thread: thread({ resolved: true, approvalStatus: 'approved' }),
      canEdit: false,
      onReopen: (id) => reopened.push(id),
    }),
  );
  const status = page.getByTestId(feedbackThreadStatusTestId(THREAD_ID));
  await expect(status).toContainText('Resolved');
  await page.getByTestId(feedbackThreadReopenTestId(THREAD_ID)).click();
  expect(reopened).toEqual([THREAD_ID]);
});

test('FeedbackThreadRow_WhenReplyIsPosted_ShouldCallOnReplyWithTheThreadIdAndBody', async ({
  mount,
  page,
}) => {
  const replies: { id: string; body: string }[] = [];
  await mount(row({ onReply: (id, body) => replies.push({ id, body }) }));
  const ids = feedbackReplyComposerTestIds(THREAD_ID);
  await expect(page.getByTestId(ids.field)).toHaveCount(0);
  await page.getByTestId(feedbackThreadReplyTestId(THREAD_ID)).click();
  await expect(page.getByTestId(ids.field)).toBeFocused();
  await page.getByTestId(ids.field).fill('Thanks, fixed in the next version.');
  await page.getByTestId(ids.submit).click();
  expect(replies).toEqual([{ id: THREAD_ID, body: 'Thanks, fixed in the next version.' }]);
  // The reply box closes again, and the focus is not lost with it.
  await expect(page.getByTestId(ids.field)).toHaveCount(0);
  await expect(page.getByTestId(feedbackThreadReplyTestId(THREAD_ID))).toBeFocused();
});

test('FeedbackThreadRow_WhenAReplyIsCancelled_ShouldCloseTheBoxWithoutReplying', async ({
  mount,
  page,
}) => {
  const replies: unknown[] = [];
  await mount(row({ onReply: (...args) => replies.push(args) }));
  const ids = feedbackReplyComposerTestIds(THREAD_ID);
  await page.getByTestId(feedbackThreadReplyTestId(THREAD_ID)).click();
  await page.getByTestId(ids.field).fill('Never mind');
  await page.getByTestId(ids.cancel).click();

  await expect(page.getByTestId(ids.field)).toHaveCount(0);
  await expect(page.getByTestId(feedbackThreadReplyTestId(THREAD_ID))).toBeFocused();
  expect(replies).toEqual([]);
});

test('FeedbackThreadRow_WhenTabbingFromApprove_ShouldMoveToReject', async ({ mount, page }) => {
  await mount(row({ thread: thread({ approvalStatus: 'pending' }), canEdit: true }));
  await page.getByTestId(feedbackThreadApproveTestId(THREAD_ID)).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId(feedbackThreadRejectTestId(THREAD_ID))).toBeFocused();
});

const REPLY_ID = 'reply-1';

function reply(overrides: Partial<FeedbackReply> = {}): FeedbackReply {
  return {
    id: REPLY_ID,
    authorName: 'Jordan',
    byAgent: false,
    isMe: false,
    body: 'Could you add a source citation?',
    approvalStatus: 'approved',
    rejectionReason: null,
    atLabel: '1 hour ago',
    ...overrides,
  };
}

test('screenshot: reply pending shown to viewer', async ({ mount, page }) => {
  await mount(
    row({ thread: thread({ replies: [reply({ approvalStatus: 'pending' })] }), canEdit: false }),
  );
  await expect(page.getByTestId(feedbackReplyStatusTestId(REPLY_ID))).toContainText(
    'Waiting for approval',
  );
  await expect(page).toHaveScreenshot();
});

test('screenshot: reply rejected with reason', async ({ mount, page }) => {
  await mount(
    row({
      thread: thread({
        replies: [
          reply({ approvalStatus: 'rejected', rejectionReason: 'Already cited in the notes' }),
        ],
      }),
    }),
  );
  await expect(page.getByTestId(feedbackReplyStatusTestId(REPLY_ID))).toHaveText(
    'Not taken: Already cited in the notes',
  );
  await expect(page).toHaveScreenshot();
});

test('screenshot: reply pending shows approve and reject to editor', async ({ mount, page }) => {
  await mount(
    row({ thread: thread({ replies: [reply({ approvalStatus: 'pending' })] }), canEdit: true }),
  );
  await expect(page.getByTestId(feedbackReplyApproveTestId(REPLY_ID))).toBeVisible();
  await expect(page.getByTestId(feedbackReplyRejectTestId(REPLY_ID))).toBeVisible();
  await expect(page).toHaveScreenshot();
});
