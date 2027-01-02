using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The real relay, whose refresh fails as often as a test asks for a deck.
public sealed class FaultyRelay(IAudienceRelay inner, RefreshFaults faults) : IAudienceRelay
{
    public Task<AudienceState?> CurrentAsync(string deckId, string? language) => inner.CurrentAsync(deckId, language);

    public Task StartedAsync(string deckId) => inner.StartedAsync(deckId);

    public Task EndedAsync(string deckId) => inner.EndedAsync(deckId);

    public Task RefreshAsync(string deckId)
        => faults.Take(deckId) ? throw new LiveUnavailableException("The refresh failed.", null) : inner.RefreshAsync(deckId);
}
