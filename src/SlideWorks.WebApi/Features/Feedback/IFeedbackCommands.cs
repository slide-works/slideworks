using SlideWorks.WebApi.Features.Feedback.Views;

namespace SlideWorks.WebApi.Features.Feedback;

// Writes to a deck's feedback (SW-2070). Every method answers the deck's full feedback after the change (mirroring
// IQaSettings/QaController's settings routes), and throws NotFoundException (404, never 403, never a new exception
// type) for a failed gate or a commentId that is unknown or belongs to a different deck, checked before anything else
// is written.
public interface IFeedbackCommands
{
    // Gate: CanCommentAsync. slide is 1-based. Auto-approved on creation when the author can edit the deck (D4);
    // otherwise left pending. Throws NotFoundException ("Slide not found") for a slide number the deck doesn't have.
    Task<DeckFeedbackView> CreateAsync(string deckId, int slide, string body);

    // One level deep only. Gate: CanCommentAsync. Always auto-approved. Refused (same NotFoundException as an unknown
    // id) when commentId already has a ParentCommentId.
    Task<DeckFeedbackView> ReplyAsync(string deckId, Guid commentId, string body);

    // Top-level only; gate: CanEditAsync. Re-approving a rejected comment overwrites the rejection; idempotent either way.
    Task<DeckFeedbackView> ApproveAsync(string deckId, Guid commentId);

    // Top-level only; gate: CanEditAsync. An empty or blank reason stores as null.
    Task<DeckFeedbackView> RejectAsync(string deckId, Guid commentId, string? reason);

    // Gate: CanCommentAsync. Idempotent: reopening an already-open comment is a no-op.
    Task<DeckFeedbackView> ReopenAsync(string deckId, Guid commentId);

    // SW-2082 addition (SW-2070's Contracts names this "one internal service method" without a signature): the only
    // path to ResolvedAt (D11). Called once per entry by the answer_feedback MCP tool (Features/Feedback/Mcp, a
    // sibling task), after that tool has already decided the entry is for an approved, top-level comment. Top-level
    // only; gate: CanEditAsync (an agent acts as its presenter, so this is reachable only by the deck's own author or
    // a write-viewer's agent). Posts reply as a new agent reply (ByAgent = true) under commentId; changed additionally
    // resolves commentId itself. No REST route calls this.
    Task<DeckFeedbackView> AnswerAsync(string deckId, Guid commentId, string reply, bool changed);
}
