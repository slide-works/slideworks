using SlideWorks.WebApi.Features.Join.Views;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Templates;

namespace SlideWorks.WebApi.Features.Decks.Views;

// GET /api/play/{id}: everything the player needs in one request (deck-play.json, K4). The same shape as the sample
// deck (K3). It never contains notes. Look is the deck's resolved look (L6) and Join how the room reaches it (J1). IsOwner is true for the signed-in person who owns the deck and for a person with write (C5), the same rule as
// Go live (IDeckAccess.CanPresentAsync); it is false for every other viewer, and always on the render API. SharedWithMe is true
// only for a signed-in person, not an agent, who is not IsOwner and is named on a deck that isn't private, the rule behind
// Shared with you on the Decks page; it is false for every other viewer, and always on the render API. CanComment is
// IDeckAccess.CanCommentAsync (SW-2070); the render API and the draft/preview path have no real viewer to check, so
// they pass false.
public sealed record DeckPlayView(
    string Id,
    string Slug,
    string Title,
    string? Author,
    IReadOnlyList<DeckPart> Parts,
    LookView Look,
    JoinView Join,
    bool IsOwner,
    IReadOnlyList<DeckPlaySlide> Slides,
    bool SharedWithMe = false,
    bool CanComment = false)
{
    public static DeckPlayView From(Deck deck, IEnumerable<Slide> slides, ResolvedTemplate template, LookView look, JoinView join, bool isOwner, bool sharedWithMe = false, bool canComment = false)
        => From(deck, slides.Select(slide => DeckPlaySlide.From(slide, template)), look, join, isOwner, sharedWithMe, canComment);

    // The view from slides already built, such as slides merged in a language.
    public static DeckPlayView From(Deck deck, IEnumerable<DeckPlaySlide> slides, LookView look, JoinView join, bool isOwner, bool sharedWithMe = false, bool canComment = false)
        => new(deck.Id, deck.Slug, deck.Title, deck.Author, DeckParts.Read(deck), look, join, isOwner, slides.ToList(), sharedWithMe, canComment);
}
