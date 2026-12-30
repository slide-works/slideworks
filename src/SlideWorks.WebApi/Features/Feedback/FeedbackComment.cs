namespace SlideWorks.WebApi.Features.Feedback;

// Feedback left on a slide (SW-2070): one thread per top-level comment, plus its one level of replies (ParentCommentId set once,
// never again, never on a reply). AuthorEmail/AuthorName are a point-in-time snapshot, like ActivityEntryRow.ActorName.
// ApprovedAt/RejectedAt/RejectionReason are top-level only and mutually exclusive; both null means pending. ResolvedAt is
// set only through answer_feedback (D11, Features/Feedback/Mcp, not this task). Never deleted: when its slide is deleted
// (D7), the read side excludes comments whose slide has DeletedAt set.
public class FeedbackComment
{
    public Guid Id { get; set; }

    public required string DeckId { get; set; }

    public Guid SlideId { get; set; }

    public Guid? ParentCommentId { get; set; }

    public required string AuthorEmail { get; set; }

    public required string AuthorName { get; set; }

    public bool ByAgent { get; set; }

    public required string Body { get; set; }

    public DateTimeOffset? ApprovedAt { get; set; }

    public DateTimeOffset? RejectedAt { get; set; }

    public string? RejectionReason { get; set; }

    public DateTimeOffset? ResolvedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
