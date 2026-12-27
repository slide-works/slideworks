using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Sharing.Sources;

namespace SlideWorks.WebApi.Features.Render;

// Which decks may name themselves to anyone (D12): only a deck that anyone with the link can open, through its own sharing
// or its parent's (SW-1922 C2). The share card, the Open Graph tags and the guest page's link ask this first, so an unknown, private or named-viewer deck never starts a render or reads its title.
[RegisterPerRequest]
public class LinkDecks(IDeckSources sources)
{
    public Task<bool> IsLinkSharedAsync(string deckId)
        => sources.IsOpenByLinkAsync(deckId);
}
