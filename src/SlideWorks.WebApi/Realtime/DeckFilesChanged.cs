namespace SlideWorks.WebApi.Realtime;

// A deck's files changed (SW-569 C5): added, replaced, renamed, linked, removed or put back. Carries no detail on purpose,
// like DeckChanged.
public sealed record DeckFilesChanged(string DeckId) : DeckEvent(DeckId);
