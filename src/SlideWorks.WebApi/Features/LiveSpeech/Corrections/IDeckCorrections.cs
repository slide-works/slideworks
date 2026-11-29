using SlideWorks.Core.Captions;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// A deck's corrections list, in the owner's order. Singleton-safe, never throws (a failure is logged and gives an empty list).
public interface IDeckCorrections
{
    Task<IReadOnlyList<DeckCorrection>> ForDeckAsync(string deckId, CancellationToken cancellationToken);
}
