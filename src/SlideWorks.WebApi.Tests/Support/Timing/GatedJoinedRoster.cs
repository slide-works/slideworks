using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// A roster that holds one joined-count read after it has returned, outside the roster lock, so the caller (the relay) has a
// count and its revision but has not sent it yet. Arm "joined-read" on the gate, or "count" to hold a joined count the same
// way after it has returned. Every other call goes straight to the roster.
public sealed class GatedJoinedRoster(IAudienceRoster inner, Gate gate) : IAudienceRoster
{
    public async Task<JoinedReading?> ReadJoinedAsync(string sessionId)
    {
        var read = await inner.ReadJoinedAsync(sessionId);
        await gate.PassAsync("joined-read");
        return read;
    }

    public Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId) => inner.JoinAsync(deckId, sessionId, guestId, connectionId);

    public Task<RosterLeave?> LeaveAsync(string connectionId) => inner.LeaveAsync(connectionId);

    public Task<string?> DeckOfAsync(string connectionId) => inner.DeckOfAsync(connectionId);

    public Task ChooseAsync(string connectionId, string language) => inner.ChooseAsync(connectionId, language);

    public Task ListenAsync(string connectionId, bool listening) => inner.ListenAsync(connectionId, listening);

    public Task<AudienceSeat?> ReadSeatAsync(string connectionId) => inner.ReadSeatAsync(connectionId);

    public Task<AudienceSeat?> PlaceAsync(string connectionId, string language, string deckId) => inner.PlaceAsync(connectionId, language, deckId);

    public Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId) => inner.SeatsAsync(deckId);

    public async Task<int> CountAsync(string sessionId)
    {
        var count = await inner.CountAsync(sessionId);
        await gate.PassAsync("count");
        return count;
    }

    public Task<int> JoinedAsync(string sessionId) => inner.JoinedAsync(sessionId);

    public Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId) => inner.ReadingAsync(deckId);

    public Task OpenedAsync(string deckId, string sessionId) => inner.OpenedAsync(deckId, sessionId);

    public Task ClosedAsync(string deckId, string sessionId) => inner.ClosedAsync(deckId, sessionId);
}
