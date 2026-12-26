namespace SlideWorks.WebApi.Features.Clock;

// Telling everyone that a round closed when its time ran out, and trying again while that fails (C1). The close is
// committed before the announcement, so its source no longer finds the round: without this nobody would be told, and a
// phone stays open until something else changes the deck. A deadline source owns one, calls AnnounceAsync for each round
// it closed and RetryAsync first in each turn. announce must send the round's present state, so a repeat is harmless.
//
// The failed ids are kept in memory. A process that dies between the commit and the announcement is accepted: nobody is
// told until the deck next changes. Not thread-safe: RoundDeadlines runs one turn at a time.
public sealed class RoundAnnouncements(ILogger logger)
{
    public const int MAX_ATTEMPTS = 30;

    // The attempts that failed, by round.
    private readonly Dictionary<Guid, int> _failed = [];

    // Announces the round, and keeps it for RetryAsync when that fails. Never throws.
    public async Task AnnounceAsync(Guid roundId, Func<Guid, Task> announce)
    {
        try
        {
            await announce(roundId);
            _failed.Remove(roundId);
        }
        catch (Exception ex)
        {
            var attempts = _failed.GetValueOrDefault(roundId) + 1;
            if (attempts < MAX_ATTEMPTS)
            {
                _failed[roundId] = attempts;
                logger.LogError(ex, "Announcing that round {RoundId} closed failed, attempt {Attempts}", roundId, attempts);
                return;
            }
            _failed.Remove(roundId);
            logger.LogError("Gave up announcing that round {RoundId} closed after {Attempts} attempts", roundId, attempts);
        }
    }

    // Tries each round whose announcement failed once more.
    public async Task RetryAsync(Func<Guid, Task> announce)
    {
        foreach (var roundId in _failed.Keys.ToList())
        {
            await AnnounceAsync(roundId, announce);
        }
    }
}
