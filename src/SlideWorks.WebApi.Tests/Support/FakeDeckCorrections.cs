using SlideWorks.Core.Captions;
using SlideWorks.WebApi.Features.LiveSpeech.Corrections;

namespace SlideWorks.WebApi.Tests.Support;

// IDeckCorrections that answers the list it was given (none by default) and keeps the deck of each call.
public sealed class FakeDeckCorrections : IDeckCorrections
{
    public IReadOnlyList<DeckCorrection> List { get; set; } = [];

    public CollectedItems<string> Calls { get; } = new();

    public Task<IReadOnlyList<DeckCorrection>> ForDeckAsync(string deckId, CancellationToken cancellationToken)
    {
        Calls.Add(deckId);
        return Task.FromResult(List);
    }
}
