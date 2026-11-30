namespace SlideWorks.WebApi.Realtime;

// A guest's lookup of a join code, behind the rate limit on guessing codes (J3, D20). The in-flight slot is held around the
// reads that classify the code, which are the reads the limit throttles. It is taken after the lookup has its place at the
// database (ReserveLookupAsync), so guests queueing for a connection hold none. The reservation is kept until the code is
// classified as a hit (a session) or a miss (no deck, or a deck with no session: a private deck, still a guess that found
// nothing), and the slot is settled on every exit, after the reservation is released.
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
        AudienceSessionRef? found = null;
        var slotTaken = false;
        var miss = false;
        try
        {
            // The reservation is where a lookup queues for the database; the slot is taken after it, so a burst of guests waiting
            // for a connection is not counted as lookups in flight. It is kept until the code is classified, ForDeckAsync's
            // phase read included, which runs on the connection the reservation holds: a request holding a slot never queues
            // for a second pooled connection, so slots count lookups that are running.
            await using (await sessions.ReserveLookupAsync())
            {
                if (!limiter.Allow(callerKey))
                {
                    throw refused();
                }
                slotTaken = true;
                var deckId = await sessions.DeckIdOfCodeAsync(code);
                found = deckId == null ? null : await sessions.ForDeckAsync(deckId);
                miss = found == null;
            }
        }
        finally
        {
            // Every exit settles the slot it took, a failed read or a failed reservation dispose included. Only a classified
            // miss counts as one; a failure is not a guess that found nothing.
            if (slotTaken)
            {
                if (miss)
                {
                    limiter.Miss(callerKey);
                }
                else
                {
                    limiter.Hit(callerKey);
                }
            }
        }
        return found;
    }
}
