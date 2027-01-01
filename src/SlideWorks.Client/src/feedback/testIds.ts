// Test ids for the feedback UI (SW-2070): a slide's thread list and new-thread composer, and one thread's row with
// its approve/reject/reopen actions, reply composer and replies. Shared by this task's own CT specs and by the deck
// page's author panel and the player's viewer panel (next wave). Per-thread ids take the thread's id; per-reply ids
// take the reply's id.

export const FEEDBACK_LIST_TEST_IDS = {
  list: 'feedback-list',
  // "No feedback yet."
  empty: 'feedback-list-empty',
  rows: 'feedback-list-rows',
  // What scrolls in a panel of a set height.
  scroller: 'feedback-list-scroller',
} as const;

// The composer for a new top-level thread ("New feedback").
export const FEEDBACK_NEW_COMPOSER_TEST_IDS = {
  field: 'feedback-composer-new-field',
  submit: 'feedback-composer-new-submit',
} as const;

export const feedbackThreadRowTestId = (threadId: string) => `feedback-thread-${threadId}`;
export const feedbackThreadAuthorTestId = (threadId: string) =>
  `feedback-thread-${threadId}-author`;
export const feedbackThreadBodyTestId = (threadId: string) => `feedback-thread-${threadId}-body`;
// The pending / rejected / resolved area under a thread's body.
export const feedbackThreadStatusTestId = (threadId: string) =>
  `feedback-thread-${threadId}-status`;
export const feedbackThreadApproveTestId = (threadId: string) =>
  `feedback-thread-${threadId}-approve`;
export const feedbackThreadRejectTestId = (threadId: string) =>
  `feedback-thread-${threadId}-reject`;
export const feedbackThreadRejectReasonTestId = (threadId: string) =>
  `feedback-thread-${threadId}-reject-reason`;
export const feedbackThreadRejectConfirmTestId = (threadId: string) =>
  `feedback-thread-${threadId}-reject-confirm`;
export const feedbackThreadRejectCancelTestId = (threadId: string) =>
  `feedback-thread-${threadId}-reject-cancel`;
export const feedbackThreadReopenTestId = (threadId: string) =>
  `feedback-thread-${threadId}-reopen`;
export const feedbackThreadRepliesTestId = (threadId: string) =>
  `feedback-thread-${threadId}-replies`;
export const feedbackReplyTestId = (replyId: string) => `feedback-reply-${replyId}`;

// Opens the thread's reply composer.
export const feedbackThreadReplyTestId = (threadId: string) => `feedback-thread-${threadId}-reply`;

// A thread's own reply composer ("Reply…").
export const feedbackReplyComposerTestIds = (threadId: string) => ({
  field: `feedback-thread-${threadId}-reply-field`,
  submit: `feedback-thread-${threadId}-reply-submit`,
  cancel: `feedback-thread-${threadId}-reply-cancel`,
});

// Per-reply approval state: status pill, Approve/Reject buttons and the rejection reason flow (SW-2183).
export const feedbackReplyStatusTestId = (replyId: string) => `feedback-reply-${replyId}-status`;
export const feedbackReplyApproveTestId = (replyId: string) => `feedback-reply-${replyId}-approve`;
export const feedbackReplyRejectTestId = (replyId: string) => `feedback-reply-${replyId}-reject`;
export const feedbackReplyRejectReasonTestId = (replyId: string) =>
  `feedback-reply-${replyId}-reject-reason`;
export const feedbackReplyRejectConfirmTestId = (replyId: string) =>
  `feedback-reply-${replyId}-reject-confirm`;
export const feedbackReplyRejectCancelTestId = (replyId: string) =>
  `feedback-reply-${replyId}-reject-cancel`;
