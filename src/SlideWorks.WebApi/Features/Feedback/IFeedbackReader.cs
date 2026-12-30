using SlideWorks.WebApi.Features.Feedback.Views;

namespace SlideWorks.WebApi.Features.Feedback;

// The feedback on a deck (SW-2070), read by the deck page's author panel and the player's viewer panel through the same
// endpoint. Gated on IDeckAccess.CanCommentAsync: an unknown deck and a caller who may not comment both throw
// NotFoundException, so a caller can never tell the two apart (the Feature's "Refusal side effect" rule).
public interface IFeedbackReader
{
    Task<DeckFeedbackView> GetAsync(string deckId);

    // Same read model as GetAsync, for get_feedback (Features/Feedback/Mcp): no CanCommentAsync gate of its own, since
    // that gate is person-only and get_feedback always runs as an agent actor. The caller (FeedbackAgentAccess) requires
    // CanEditAsync first, the same pattern every other MCP read tool in this codebase already uses.
    Task<DeckFeedbackView> GetForAgentAsync(string deckId);
}
