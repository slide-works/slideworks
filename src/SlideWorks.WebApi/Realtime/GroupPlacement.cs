using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;

namespace SlideWorks.WebApi.Realtime;

// Moves one roster seat to the slide-state group of its effective language for the feed, under the deck's feed lease, so it
// must not wait on a connection that is gone: on the Redis backplane a group add for a connection no pod owns any more waits
// about 30 s for an ack, and every publish and poll close of the deck waits behind it. The backplane does not honour a
// cancellation token during that wait, so the wait is abandoned after AudienceFeedOptions.GroupChangeLimit.
//
// The group add comes first and is the bounded step; the roster placement is committed only after it succeeded. A change that
// times out therefore leaves the placement exactly as it was (a null one stays null), and the next publish tries again for a
// connection that is still there, while a dead one leaves with its disconnect. The abandoned add goes on in the background and
// may finish later: each attempt takes a generation per connection, and a late completion never touches the roster. A late
// success takes the connection out of the group it was added to, unless a newer attempt aims at that same group; a late
// failure is only logged.
[RegisterSingleton]
public sealed class GroupPlacement(TimeProvider clock, AudienceFeedOptions options, ILogger<GroupPlacement> logger)
{
    private readonly Lock _lock = new();
    private readonly Dictionary<string, (long Generation, string Language)> _latest = [];
    private long _generation;

    // True when the seat is now placed in the language's group; false when the change was skipped or the connection is gone.
    public async Task<bool> PlaceAsync(IAudienceRoster roster, IGroupManager groups, string deckId, AudienceSeat seat, string language)
    {
        var connectionId = seat.ConnectionId;
        var generation = Begin(connectionId, language);
        var add = groups.AddToGroupAsync(connectionId, AudienceSlideGroups.Name(deckId, language));
        if (!await CompletedInTimeAsync(add))
        {
            logger.LogWarning("The group change for connection {ConnectionId} on deck {DeckId} timed out; skipped", connectionId, deckId);
            _ = FinishAbandonedAsync(add, groups, deckId, connectionId, language, generation);
            return false;
        }
        await add;
        End(connectionId, generation);
        var before = await roster.PlaceAsync(connectionId, language, deckId);
        if (before is null)
        {
            // The connection left the roster meanwhile: the add reached a group it must not stay in.
            await TryRemoveAsync(groups, deckId, connectionId, language);
            return false;
        }
        if (before.Placed is { } placed && placed != language && !await CompletedInTimeAsync(groups.RemoveFromGroupAsync(connectionId, AudienceSlideGroups.Name(deckId, placed))))
        {
            logger.LogWarning("Taking connection {ConnectionId} out of its old group on deck {DeckId} timed out", connectionId, deckId);
        }
        return true;
    }

    private async Task<bool> CompletedInTimeAsync(Task change)
    {
        using var timeout = new CancellationTokenSource();
        if (await Task.WhenAny(change, Task.Delay(options.GroupChangeLimit, clock, timeout.Token)) != change)
        {
            return false;
        }
        await timeout.CancelAsync();
        return true;
    }

    private async Task FinishAbandonedAsync(Task add, IGroupManager groups, string deckId, string connectionId, string language, long generation)
    {
        try
        {
            await add;
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "The abandoned group change for connection {ConnectionId} on deck {DeckId} failed", connectionId, deckId);
            End(connectionId, generation);
            return;
        }
        if (End(connectionId, generation) || NewerAimsElsewhere(connectionId, language))
        {
            await TryRemoveAsync(groups, deckId, connectionId, language);
        }
    }

    private async Task TryRemoveAsync(IGroupManager groups, string deckId, string connectionId, string language)
    {
        try
        {
            await groups.RemoveFromGroupAsync(connectionId, AudienceSlideGroups.Name(deckId, language));
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "Taking connection {ConnectionId} out of the late group on deck {DeckId} failed", connectionId, deckId);
        }
    }

    private long Begin(string connectionId, string language)
    {
        lock (_lock)
        {
            var generation = ++_generation;
            _latest[connectionId] = (generation, language);
            return generation;
        }
    }

    // Forgets the attempt when it is still the connection's latest. True then, false when a newer one has taken over.
    private bool End(string connectionId, long generation)
    {
        lock (_lock)
        {
            if (!_latest.TryGetValue(connectionId, out var latest) || latest.Generation != generation)
            {
                return false;
            }
            _latest.Remove(connectionId);
            return true;
        }
    }

    private bool NewerAimsElsewhere(string connectionId, string language)
    {
        lock (_lock)
        {
            return _latest.TryGetValue(connectionId, out var latest) && latest.Language != language;
        }
    }
}
