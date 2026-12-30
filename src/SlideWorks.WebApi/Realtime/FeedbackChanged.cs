namespace SlideWorks.WebApi.Realtime;

// A deck's feedback changed (SW-2070): a comment, reply, approval, rejection, resolve or reopen. Carries no detail on
// purpose, like DeckChanged; a viewer re-reads GET /api/decks/{id}/feedback.
public sealed record FeedbackChanged(string DeckId) : DeckEvent(DeckId);
