using SlideWorks.WebApi.Features.Look.Views;

namespace SlideWorks.WebApi.Features.Decks.Views;

// GET /api/decks/{id}/cover: what the library needs to draw one deck's first slide (deck-cover.json), for anyone who may
// open the deck. Slide is null when the deck has none; DeepDives are the later slides flagged deep_dive, which a divider
// lists; Total counts the live slides. Like the player's, it never carries notes.
public sealed record DeckCoverView(
    string Title,
    string? Author,
    IReadOnlyList<DeckPart> Parts,
    LookView Look,
    int Total,
    DeckPlaySlide? Slide,
    IReadOnlyList<DeckPlaySlide> DeepDives);
