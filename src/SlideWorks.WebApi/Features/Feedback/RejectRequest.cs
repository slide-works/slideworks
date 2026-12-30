namespace SlideWorks.WebApi.Features.Feedback;

// The body of POST /api/decks/{id}/feedback/{commentId}/reject: an optional reason, shown to the author of a rejected
// comment (D6). An empty or blank reason stores as null.
public sealed record RejectRequest(string? Reason);
