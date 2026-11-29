using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support;

// IAudienceRoster for tests that need only ReadingAsync (the languages guests read): Set what a deck answers with, and
// change it between calls. A deck with nothing set answers empty. Every other member is not supported.
public sealed class FakeReadingRoster : IAudienceRoster
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, IReadOnlyList<ReadingInCount>> _reading = new(StringComparer.Ordinal);

    public void Set(string deckId, params string[] languages)
    {
        lock (_gate)
        {
            _reading[deckId] = [.. languages.Select(code => new ReadingInCount(code, 1))];
        }
    }

    public Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId)
    {
        lock (_gate)
        {
            return Task.FromResult(_reading.GetValueOrDefault(deckId, []));
        }
    }

    public Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId) => throw new NotSupportedException();

    public Task<RosterLeave?> LeaveAsync(string connectionId) => throw new NotSupportedException();

    public Task<string?> DeckOfAsync(string connectionId) => throw new NotSupportedException();

    public Task ChooseAsync(string connectionId, string language) => throw new NotSupportedException();

    public Task<AudienceSeat?> PlaceAsync(string connectionId, string language) => throw new NotSupportedException();

    public Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId) => throw new NotSupportedException();

    public Task<int> CountAsync(string sessionId) => throw new NotSupportedException();

    public Task<int> JoinedAsync(string sessionId) => throw new NotSupportedException();

    public Task OpenedAsync(string deckId, string sessionId) => throw new NotSupportedException();

    public Task ClosedAsync(string deckId, string sessionId) => throw new NotSupportedException();
}
