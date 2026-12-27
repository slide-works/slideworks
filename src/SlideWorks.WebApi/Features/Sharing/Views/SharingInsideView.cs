using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Sharing.Views;

// What a deck's parent adds to who can open it (C7). Title is null when the parent is hidden from the deck's owner.
public sealed record SharingInsideView(string? Title, SharingSummary Sharing);
