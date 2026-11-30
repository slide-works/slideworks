namespace SlideWorks.WebApi.Realtime;

// A guest's lookup of a join code, behind the rate limit on guessing codes (J3, D20). The in-flight slot is held around the
// reads that classify the code, which are the reads the limit throttles. It is taken after the lookup has its place at the
// database (ReserveLookupAsync), so guests queueing for a connection hold none, and it is held until the code is classified as
// a hit (a session) or a miss (no deck, or a deck with no session: a private deck, still a guess that found nothing). It is
// settled before the rest of the join reads the session's phase rule.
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
        }
        // The slot stays held until the lookup is classified: a code that finds a deck but no session (a private deck) is a miss,
        // so the phase read is still a lookup in flight, and concurrent private-deck lookups stay under MAX_IN_FLIGHT.
        AudienceSessionRef? found;
        try
        {
            found = await sessions.ForDeckAsync(deckId);
        }
        catch
        {
            // Not a guess that found nothing: settle the slot without a miss, then let the failure through.
            limiter.Hit(callerKey);
            throw;
        }
        if (found == null)
        {
            limiter.Miss(callerKey);
            return null;
        }
        limiter.Hit(callerKey);
        return found;
    }
}
