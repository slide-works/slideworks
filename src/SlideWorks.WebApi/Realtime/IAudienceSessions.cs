namespace SlideWorks.WebApi.Realtime;

// Finds an audience session by its join code or its deck (J3). This is the only place the phase rule lives:
//   live   while a session is open;
//   ended  when the last session ended under 2 hours ago;
//   lobby  otherwise, but only for a deck that has a join slide, has the join bar on, or has gone live before (D17).
// Any other code or deck gives null, which means "no session". Nothing else computes a phase.
//
// The real implementation reads the database, so it is registered per request. A singleton (the relay, the hub's bus) must
// not hold it: open a scope per call with IServiceScopeFactory, as CachingCardRenderer does.
public interface IAudienceSessions
{
    Task<AudienceSessionRef?> FindAsync(string code);

    // Only the join-code lookup: the deck the code belongs to, or null. It does not read the phase, which is ForDeckAsync's
    // work, so a caller throttling guesses at codes (JoinCodeLookup) reads it apart from the phase. The in-flight slot spans
    // the whole classification, DeckIdOfCodeAsync and ForDeckAsync both, under one reservation. The default goes through FindAsync, for a stand-in that has no database.
    async Task<string?> DeckIdOfCodeAsync(string code) => (await FindAsync(code))?.DeckId;

    // Takes whatever DeckIdOfCodeAsync has to queue for (the real one, a database connection from a bounded pool) before the
    // caller registers its lookup as in flight, so waiting in that queue does not count against the in-flight cap: the cap
    // bounds lookups that are running, not guests waiting their turn. The caller keeps the reservation until the code is
    // classified, so DeckIdOfCodeAsync and ForDeckAsync run on it and never queue for a second connection while a slot is
    // held. Dispose releases it, after which the slot is settled. The default has nothing to queue for.
    ValueTask<IAsyncDisposable> ReserveLookupAsync() => ValueTask.FromResult<IAsyncDisposable>(NoReservation.Instance);

    private sealed class NoReservation : IAsyncDisposable
    {
        public static readonly NoReservation Instance = new();

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    Task<AudienceSessionRef?> ForDeckAsync(string deckId);

    // Whether any of the decks has a live session. The real implementation answers with one query; the default asks
    // deck by deck, for a stand-in that has no database.
    async Task<bool> AnyLiveAsync(IReadOnlyCollection<string> deckIds)
    {
        foreach (var deckId in deckIds)
        {
            if ((await ForDeckAsync(deckId))?.Phase == AudiencePhase.Live)
            {
                return true;
            }
        }
        return false;
    }
}
