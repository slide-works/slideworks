using Agoda.IoC.Core;
using SlideWorks.Core.Captions;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// TODO: the real reader of DeckCorrectionRow replaces this; until then every deck has no corrections.
[RegisterSingleton(For = typeof(IDeckCorrections))]
public sealed class EmptyDeckCorrections : IDeckCorrections
{
    public Task<IReadOnlyList<DeckCorrection>> ForDeckAsync(string deckId, CancellationToken cancellationToken)
        => Task.FromResult<IReadOnlyList<DeckCorrection>>([]);
}
