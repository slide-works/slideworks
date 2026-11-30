namespace SlideWorks.WebApi.Realtime;

// A guest's lookup of a join code, behind the rate limit on guessing codes (J3, D20). The in-flight slot is held around the
// one read that finds the code's deck, which is the read the limit throttles. It is taken after the lookup has its place at the
// database (ReserveLookupAsync) and settled before the session's phase is read: a room of real guests behind one address
// would otherwise hold slots while queueing for connections and across every query of the phase rule, and a slow or busy
// database would turn the in-flight cap into a cap on the room. A code that finds a deck but no session (a private deck)
// is still a guess that found nothing, so it counts as a miss through RecordMiss, the budget Miss counts toward.
public static class JoinCodeLookup
{
    // The code's session, or null when it has none, which has been counted as a miss. `refused` builds the exception for a
    // caller that is over the limit; nothing is looked up then.
    public static async Task<AudienceSessionRef?> FindAsync(
        this IAudienceSessions sessions, IJoinLookupLimiter limiter, string callerKey, string code, Func<Exception> refused)
    {
        // A caller already out of misses is refused before it takes anything from the database.
        if (limiter.OverMissLimit(callerKey))
        {
            throw refused();
        }
        string? deckId;
        // The reservation is where a lookup queues for the database; the slot is taken after it, so a burst of guests waiting
        // for a connection is not counted as lookups in flight.
        await using (await sessions.ReserveLookupAsync())
        {
            if (!limiter.Allow(callerKey))
            {
                throw refused();
            }
            deckId = await sessions.DeckIdOfCodeAsync(code);
            if (deckId == null)
            {
                limiter.Miss(callerKey);
                return null;
            }
            limiter.Hit(callerKey);
        }
        var found = await sessions.ForDeckAsync(deckId);
        if (found == null)
        {
            limiter.RecordMiss(callerKey);
        }
        return found;
    }
}
