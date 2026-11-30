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
    private readonly Dictionary<string, Attempt> _latest = [];
    private long _generation;

    private sealed record Attempt(long Generation, string Language, int Abandoned);

    // True when the seat is now placed in the language's group; false when the change was skipped or the connection is gone.
    public async Task<bool> PlaceAsync(IAudienceRoster roster, IGroupManager groups, string deckId, AudienceSeat seat, string language)
    {
        var connectionId = seat.ConnectionId;
        var generation = Begin(connectionId, language);
        var add = groups.AddToGroupAsync(connectionId, AudienceSlideGroups.Name(deckId, language));
        if (!await CompletedInTimeAsync(add))
        {
            logger.LogWarning("The group change for connection {ConnectionId} on deck {DeckId} timed out; skipped", connectionId, deckId);
            Abandon(connectionId);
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
            Settle(connectionId, generation, language);
            return;
        }
        if (Settle(connectionId, generation, language))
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
            _latest[connectionId] = new Attempt(generation, language, _latest.TryGetValue(connectionId, out var held) ? held.Abandoned : 0);
            return generation;
        }
    }

    // The attempt finished in time: forgotten unless an abandoned one of the connection is still out, which needs the latest
    // attempt's group to be compared with.
    private void End(string connectionId, long generation)
    {
        lock (_lock)
        {
            if (_latest.TryGetValue(connectionId, out var latest) && latest.Generation == generation && latest.Abandoned == 0)
            {
                _latest.Remove(connectionId);
            }
        }
    }

    private void Abandon(string connectionId)
    {
        lock (_lock)
        {
            var latest = _latest[connectionId];
            _latest[connectionId] = latest with { Abandoned = latest.Abandoned + 1 };
        }
    }

    // An abandoned attempt has finished. True when its group is not where the connection is meant to be (no newer attempt aims
    // at the same group), so a late add must be undone. The latest attempt is forgotten once no abandoned one is out.
    private bool Settle(string connectionId, long generation, string language)
    {
        lock (_lock)
        {
            if (!_latest.TryGetValue(connectionId, out var latest))
            {
                return true;
            }
            var undo = latest.Generation == generation || latest.Language != language;
            if (latest.Abandoned <= 1)
            {
                _latest.Remove(connectionId);
            }
            else
            {
                _latest[connectionId] = latest with { Abandoned = latest.Abandoned - 1 };
            }
            return undo;
        }
    }
}
