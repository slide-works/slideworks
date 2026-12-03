using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support;

// IAudienceRoster for tests that need only ReadingAsync (the languages guests read): Set what a deck answers with, and
// change it between calls. A deck with nothing set answers empty. Hold makes ReadingAsync wait until Release; Throw makes it
// throw; Calls keeps each deck asked, in order. Every other member is not supported.
public sealed class FakeReadingRoster : IAudienceRoster
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, IReadOnlyList<ReadingInCount>> _reading = new(StringComparer.Ordinal);

    private TaskCompletionSource? _held;
    private bool _throws;

    public CollectedItems<string> Calls { get; } = new();

    public void Hold()
    {
        lock (_gate)
        {
            _held = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public void Release()
    {
        lock (_gate)
        {
            _held?.TrySetResult();
        }
    }

    public void Throw()
    {
        lock (_gate)
        {
            _throws = true;
        }
    }

    public void Set(string deckId, params string[] languages)
    {
        lock (_gate)
        {
            _reading[deckId] = [.. languages.Select(code => new ReadingInCount(code, 1))];
        }
    }

    public async Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId)
    {
        Task? held;
        bool throws;
        lock (_gate)
        {
            held = _held?.Task;
            throws = _throws;
        }
        Calls.Add(deckId);
        if (held != null)
        {
            await held;
        }
        if (throws)
        {
            throw new InvalidOperationException("The roster is gone.");
        }
        lock (_gate)
        {
            return _reading.GetValueOrDefault(deckId, []);
        }
    }

    public Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId) => throw new NotSupportedException();

    public Task<RosterLeave?> LeaveAsync(string connectionId) => throw new NotSupportedException();

    public Task<string?> DeckOfAsync(string connectionId) => throw new NotSupportedException();

    public Task ChooseAsync(string connectionId, string language) => throw new NotSupportedException();

    public Task ListenAsync(string connectionId, bool listening) => throw new NotSupportedException();

    public Task<AudienceSeat?> ReadSeatAsync(string connectionId) => throw new NotSupportedException();

    public Task<AudienceSeat?> PlaceAsync(string connectionId, string language, string deckId) => throw new NotSupportedException();

    public Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId) => throw new NotSupportedException();

    public Task<int> CountAsync(string sessionId) => throw new NotSupportedException();

    public Task<int> JoinedAsync(string sessionId) => throw new NotSupportedException();
    public Task<JoinedReading?> ReadJoinedAsync(string sessionId) => throw new NotSupportedException();

    public Task OpenedAsync(string deckId, string sessionId) => throw new NotSupportedException();

    public Task ClosedAsync(string deckId, string sessionId) => throw new NotSupportedException();
}
