import { useRef, useState, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { initials } from '../components/initials';
import { FeedbackComposer } from './FeedbackComposer';
import {
  feedbackReplyApproveTestId,
  feedbackReplyComposerTestIds,
  feedbackReplyRejectCancelTestId,
  feedbackReplyRejectConfirmTestId,
  feedbackReplyRejectReasonTestId,
  feedbackReplyRejectTestId,
  feedbackReplyStatusTestId,
  feedbackReplyTestId,
  feedbackThreadApproveTestId,
  feedbackThreadAuthorTestId,
  feedbackThreadBodyTestId,
  feedbackThreadRejectCancelTestId,
  feedbackThreadRejectConfirmTestId,
  feedbackThreadRejectReasonTestId,
  feedbackThreadRejectTestId,
  feedbackThreadReopenTestId,
  feedbackThreadRepliesTestId,
  feedbackThreadReplyTestId,
  feedbackThreadRowTestId,
  feedbackThreadStatusTestId,
} from './testIds';
import type { FeedbackReply, FeedbackThread } from './useFeedback';

export type FeedbackThreadRowProps = {
  thread: FeedbackThread;
  // Whether the person viewing can edit the deck: only gates Approve/Reject (D5 lets anyone who can comment
  // reopen a resolved thread, so Reopen is never gated here).
  canEdit: boolean;
  onReply: (threadId: string, body: string) => void;
  onApprove: (threadId: string) => void;
  onReject: (threadId: string, reason?: string) => void;
  onReopen: (threadId: string) => void;
};

const PILL_CLASS = 'w-fit rounded-xl px-2.5 py-0.5 text-[12px] font-semibold';

const COLOURS = ['blue', 'teal', 'violet', 'amber', 'pink', 'green'];

// The feedback carries only names, so each name gets one colour and keeps it; the agent's is always grey.
function colourOf(name: string): string {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973;
  return COLOURS[sum % COLOURS.length];
}

// Marks what the author's agent wrote, so its answers are never taken for a person's.
function AgentTag() {
  return (
    <span className="ml-1.5 rounded-[4px] bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.05em] text-accent-dark uppercase">
      Agent
    </span>
  );
}

// Who wrote something, when, and what, beside their initials. children go under the words.
function Comment({
  by,
  authorTestId,
  bodyTestId,
  children,
}: {
  by: { authorName: string; byAgent: boolean; atLabel: string; body: string };
  authorTestId?: string;
  bodyTestId?: string;
  children?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
      <Avatar
        avatar={{
          initials: initials(by.authorName),
          colour: by.byAgent ? 'slate' : colourOf(by.authorName),
          pictureUrl: null,
        }}
        testId="feedback-avatar"
      />
      <div className="grid content-start gap-1.5">
        <p data-testid={authorTestId} className="text-meta font-semibold text-ink">
          {by.authorName}
          {by.byAgent && <AgentTag />}
          <span className="ml-1.5 text-[12px] font-normal text-ink-muted">{by.atLabel}</span>
        </p>
        <p data-testid={bodyTestId} className="text-meta [overflow-wrap:anywhere] text-ink">
          {by.body}
        </p>
        {children}
      </div>
    </div>
  );
}

function Status({ thread }: { thread: FeedbackThread }) {
  const testId = feedbackThreadStatusTestId(thread.id);
  if (thread.resolved) {
    return (
      <span data-testid={testId} className={`${PILL_CLASS} bg-ok-soft text-ok`}>
        Resolved
      </span>
    );
  }
  if (thread.approvalStatus === 'pending') {
    return (
      <span data-testid={testId} className={`${PILL_CLASS} bg-warn-soft text-warn`}>
        Waiting for approval
      </span>
    );
  }
  if (thread.approvalStatus === 'rejected') {
    return (
      <span
        data-testid={testId}
        className={`${PILL_CLASS} bg-panel-2 [overflow-wrap:anywhere] text-ink-muted`}
      >
        {thread.rejectionReason === null ? 'Not taken' : `Not taken: ${thread.rejectionReason}`}
      </span>
    );
  }
  return null;
}

// One reply in the thread list. Shows the approval state below the body when the reply is pending or rejected (SW-2183).
// Approve and Reject show only while canEdit and the reply is pending; both use the same onApprove/onReject callbacks
// as the top-level thread, since the backend now accepts any comment id.
function ReplyRow({
  reply,
  canEdit,
  onApprove,
  onReject,
}: {
  reply: FeedbackReply;
  canEdit: boolean;
  onApprove: (id: string) => void;
  onReject: (id: string, reason?: string) => void;
}) {
  const [writing, setWriting] = useState<'rejection' | null>(null);
  const [reason, setReason] = useState('');
  const pending = reply.approvalStatus === 'pending';

  const cancelReject = () => {
    setWriting(null);
    setReason('');
  };
  const confirmReject = () => {
    const trimmed = reason.trim();
    onReject(reply.id, trimmed === '' ? undefined : trimmed);
    cancelReject();
  };

  return (
    <Comment by={reply}>
      {reply.approvalStatus === 'rejected' && (
        <span
          data-testid={feedbackReplyStatusTestId(reply.id)}
          className={`${PILL_CLASS} bg-panel-2 [overflow-wrap:anywhere] text-ink-muted`}
        >
          {reply.rejectionReason === null ? 'Not taken' : `Not taken: ${reply.rejectionReason}`}
        </span>
      )}
      {pending && !canEdit && (
        <span
          data-testid={feedbackReplyStatusTestId(reply.id)}
          className={`${PILL_CLASS} bg-warn-soft text-warn`}
        >
          Waiting for approval
        </span>
      )}
      {pending && canEdit && writing !== 'rejection' && (
        <div className="mt-0.5 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid={feedbackReplyApproveTestId(reply.id)}
            aria-label={`Approve reply by ${reply.authorName}`}
            onClick={() => onApprove(reply.id)}
            className="btn-primary px-3 py-1.5"
          >
            Approve
          </button>
          <button
            type="button"
            data-testid={feedbackReplyRejectTestId(reply.id)}
            aria-label={`Reject reply by ${reply.authorName}`}
            onClick={() => setWriting('rejection')}
            className="btn-ghost"
          >
            Reject
          </button>
        </div>
      )}
      {pending && canEdit && writing === 'rejection' && (
        <div className="grid gap-2">
          <input
            type="text"
            data-testid={feedbackReplyRejectReasonTestId(reply.id)}
            aria-label="Reason (optional)"
            placeholder="Reason (optional)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="field w-full placeholder:text-ink-muted"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid={feedbackReplyRejectConfirmTestId(reply.id)}
              onClick={confirmReject}
              className="btn-danger px-3 py-1.5"
            >
              Reject
            </button>
            <button
              type="button"
              data-testid={feedbackReplyRejectCancelTestId(reply.id)}
              onClick={cancelReject}
              className="btn-ghost"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Comment>
  );
}

// One top-level thread in the list (SW-2070): who wrote it and what, its status, its replies and its actions.
// Approve and Reject show only while canEdit and the thread is pending, Reopen on a resolved thread (anyone, per D5),
// and Reply always. Reply and Reject each open a field in place of the actions; Cancel brings them back.
export function FeedbackThreadRow({
  thread,
  canEdit,
  onReply,
  onApprove,
  onReject,
  onReopen,
}: FeedbackThreadRowProps) {
  const [writing, setWriting] = useState<'reply' | 'rejection' | null>(null);
  const [reason, setReason] = useState('');
  const replyIds = feedbackReplyComposerTestIds(thread.id);
  const pending = !thread.resolved && thread.approvalStatus === 'pending';
  // Someone else may settle the thread while the author writes a reason: there is nothing left to reject then.
  const rejecting = writing === 'rejection' && canEdit && pending;
  const replying = writing === 'reply';

  // Closing a field removes what had the focus, so the focus goes to Reply, which comes back with the actions.
  const refocus = useRef(false);
  const close = () => {
    refocus.current = true;
    setWriting(null);
    setReason('');
  };
  const takeFocusBack = (button: HTMLButtonElement | null) => {
    if (!button || !refocus.current) return;
    refocus.current = false;
    button.focus();
  };

  const confirmReject = () => {
    const trimmed = reason.trim();
    onReject(thread.id, trimmed === '' ? undefined : trimmed);
    close();
  };

  return (
    <li
      data-testid={feedbackThreadRowTestId(thread.id)}
      className="rounded-panel border border-edge-strong bg-panel p-3"
    >
      <Comment
        by={thread}
        authorTestId={feedbackThreadAuthorTestId(thread.id)}
        bodyTestId={feedbackThreadBodyTestId(thread.id)}
      >
        <Status thread={thread} />

        {thread.replies.length > 0 && (
          <ul
            data-testid={feedbackThreadRepliesTestId(thread.id)}
            className="mt-1 grid gap-2.5 border-t border-edge pt-2.5"
          >
            {thread.replies.map((reply) => (
              <li key={reply.id} data-testid={feedbackReplyTestId(reply.id)}>
                <ReplyRow
                  reply={reply}
                  canEdit={canEdit}
                  onApprove={onApprove}
                  onReject={onReject}
                />
              </li>
            ))}
          </ul>
        )}

        {rejecting && (
          <div className="grid gap-2">
            <input
              type="text"
              data-testid={feedbackThreadRejectReasonTestId(thread.id)}
              aria-label="Reason (optional)"
              placeholder="Reason (optional)"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="field w-full placeholder:text-ink-muted"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid={feedbackThreadRejectConfirmTestId(thread.id)}
                onClick={confirmReject}
                className="btn-danger px-3 py-1.5"
              >
                Reject
              </button>
              <button
                type="button"
                data-testid={feedbackThreadRejectCancelTestId(thread.id)}
                onClick={close}
                className="btn-ghost"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {replying && (
          <FeedbackComposer
            placeholder="Reply…"
            submitLabel="Reply"
            fieldTestId={replyIds.field}
            submitTestId={replyIds.submit}
            onSubmit={(body) => {
              onReply(thread.id, body);
              close();
            }}
            cancel={{ testId: replyIds.cancel, onCancel: close }}
          />
        )}

        {!rejecting && !replying && (
          <div className="mt-0.5 flex flex-wrap gap-2">
            {canEdit && pending && (
              <>
                <button
                  type="button"
                  data-testid={feedbackThreadApproveTestId(thread.id)}
                  aria-label={`Approve: ${thread.body}`}
                  onClick={() => onApprove(thread.id)}
                  className="btn-primary px-3 py-1.5"
                >
                  Approve
                </button>
                <button
                  type="button"
                  data-testid={feedbackThreadRejectTestId(thread.id)}
                  aria-label={`Reject: ${thread.body}`}
                  onClick={() => setWriting('rejection')}
                  className="btn-ghost"
                >
                  Reject
                </button>
              </>
            )}
            {thread.resolved && (
              <button
                type="button"
                data-testid={feedbackThreadReopenTestId(thread.id)}
                aria-label={`Reopen: ${thread.body}`}
                onClick={() => onReopen(thread.id)}
                className="btn-ghost"
              >
                Reopen
              </button>
            )}
            <button
              ref={takeFocusBack}
              type="button"
              data-testid={feedbackThreadReplyTestId(thread.id)}
              aria-label={`Reply: ${thread.body}`}
              onClick={() => setWriting('reply')}
              className="btn-ghost"
            >
              Reply
            </button>
          </div>
        )}
      </Comment>
    </li>
  );
}
