namespace SlideWorks.AcceptanceTests.Pages;

// A slide's feedback (SW-2070): its threads and the composer for a new top-level one. Scoped to a region (DeckPage's
// author panel under a slide's speaker notes, SW-2086; the player's viewer panel, SW-2088), so the same type reads
// either.
public sealed class FeedbackPanel(ILocator root)
{
    public ILocator List => root.GetByTestId("feedback-list");

    public ILocator Empty => root.GetByTestId("feedback-list-empty");

    public ILocator Rows => root.GetByTestId("feedback-list-rows");

    // What scrolls when the panel has a set height, as the player's has.
    public ILocator Scroller => root.GetByTestId("feedback-list-scroller");

    public ILocator NewField => root.GetByTestId("feedback-composer-new-field");

    public ILocator NewSubmit => root.GetByTestId("feedback-composer-new-submit");

    public async Task PostAsync(string body)
    {
        await NewField.FillAsync(body);
        await NewSubmit.ClickAsync();
    }

    public FeedbackThread Thread(string threadId) => new(root, threadId);
}

// One top-level thread, by its id: its author, body, approve/reject/reopen actions, replies and its own reply
// composer.
public sealed class FeedbackThread(ILocator root, string threadId)
{
    public ILocator Row => root.GetByTestId($"feedback-thread-{threadId}");

    public ILocator Author => Row.GetByTestId($"feedback-thread-{threadId}-author");

    public ILocator Body => Row.GetByTestId($"feedback-thread-{threadId}-body");

    // The pending / rejected / resolved area under the body.
    public ILocator Status => Row.GetByTestId($"feedback-thread-{threadId}-status");

    public ILocator Approve => Row.GetByTestId($"feedback-thread-{threadId}-approve");

    public ILocator Reject => Row.GetByTestId($"feedback-thread-{threadId}-reject");

    public ILocator RejectReason => Row.GetByTestId($"feedback-thread-{threadId}-reject-reason");

    public ILocator RejectConfirm => Row.GetByTestId($"feedback-thread-{threadId}-reject-confirm");

    public ILocator RejectCancel => Row.GetByTestId($"feedback-thread-{threadId}-reject-cancel");

    public ILocator Reopen => Row.GetByTestId($"feedback-thread-{threadId}-reopen");

    public ILocator Replies => Row.GetByTestId($"feedback-thread-{threadId}-replies");

    // Named ReplyRow, not Reply: the analyzer treats a bare "Reply" alongside ReplyAsync below as exposing both a
    // sync and an async version of the same method (AG0022), even though this one only locates a reply row.
    public ILocator ReplyRow(string replyId) => Row.GetByTestId($"feedback-reply-{replyId}");

    // Opens the reply composer, which is closed until then.
    public ILocator ReplyOpen => Row.GetByTestId($"feedback-thread-{threadId}-reply");

    public ILocator ReplyField => Row.GetByTestId($"feedback-thread-{threadId}-reply-field");

    public ILocator ReplySubmit => Row.GetByTestId($"feedback-thread-{threadId}-reply-submit");

    public ILocator ReplyCancel => Row.GetByTestId($"feedback-thread-{threadId}-reply-cancel");

    public async Task ReplyAsync(string body)
    {
        await ReplyOpen.ClickAsync();
        await ReplyField.FillAsync(body);
        await ReplySubmit.ClickAsync();
    }

    public async Task RejectAsync(string? reason = null)
    {
        await Reject.ClickAsync();
        if (reason is not null)
        {
            await RejectReason.FillAsync(reason);
        }
        await RejectConfirm.ClickAsync();
    }
}
