namespace SlideWorks.WebApi.Features.Feedback.Views;

// GET /api/decks/{id}/feedback (SW-2070): one shared endpoint for the deck page's author panel and the player's viewer
// panel. Slides oldest-slide-number-first; a slide with no feedback is left out. Gated on IDeckAccess.CanCommentAsync.
// Every write under the same route answers this same shape, re-read after the change.
public sealed record DeckFeedbackView(IReadOnlyList<DeckFeedbackSlideView> Slides);
