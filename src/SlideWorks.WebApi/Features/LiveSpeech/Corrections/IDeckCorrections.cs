using SlideWorks.Core.Captions;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// A deck's corrections list, in the owner's order. Singleton-safe, never throws (a failure is logged and gives an empty list).
// The list is cached for up to 30 seconds per deck; a successful PUT calls Forget so the next read sees it at once.
public interface IDeckCorrections
{
    Task<IReadOnlyList<DeckCorrection>> ForDeckAsync(string deckId, CancellationToken cancellationToken);

    // Drops the deck's cached list.
    void Forget(string deckId);
}
