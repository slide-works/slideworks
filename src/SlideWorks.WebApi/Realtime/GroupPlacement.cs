using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// Moves one roster seat to the slide-state group of its effective language, and is the one place that does it: the feed's regroup
// (which already holds the deck's feed lease, feed:<deck id>) calls PlaceAsync, and SetLanguage calls PlaceLeasedAsync, which takes
// that lease first. So on any pod every placement of a deck runs one at a time. It must not wait on a connection that is gone: on
// the Redis backplane a group add for a connection no pod owns any more waits about 30 s for an ack, and every publish and poll
// close of the deck waits behind it. The backplane does not honour a cancellation token during that wait, so the wait is abandoned
// after AudienceFeedOptions.GroupChangeLimit.
//
// The order is: add to the new group (bounded), read the seat, take the connection out of its old group (bounded, a fault
// propagates), then commit the roster placement. A step that times out leaves the placement exactly as it was (a null one stays
// null), so the next publish tries again for a connection that is still there, while a dead one leaves with its disconnect.
// Nothing commits before the old group is left, so a failed removal cannot leave a seat in two groups under a new placement.
//
// An abandoned add goes on in the background and may finish later, on any pod's schedule. Its late cleanup takes the deck's feed
// lease and reads the shared seat (roster-conn:<connection id>, through the roster) before it removes the connection from the
// group: it removes only if the shared placement no longer names that group, so a newer placement made meanwhile, here or on
// another pod, is never undone. A later failure is only logged. Each attempt also takes a generation per connection: a late
// completion skips the cleanup while a newer attempt for the same group is still active, because that attempt either commits
// or cleans up after itself on every way out without committing.
[RegisterSingleton]
public sealed class GroupPlacement(TimeProvider clock, AudienceFeedOptions options, ILiveLocks locks, ILogger<GroupPlacement> logger)
{
    private readonly Lock _lock = new();
    private readonly Dictionary<string, List<Attempt>> _attempts = [];
    private long _generation;

    private sealed record Attempt(long Generation, string Language, bool Abandoned);

    // For a caller that does not hold the deck's feed lease (SetLanguage): takes it, then places.
    public async Task<bool> PlaceLeasedAsync(IAudienceRoster roster, IGroupManager groups, string deckId, string connectionId, string language)
    {
        await using (await locks.AcquireAsync(LiveKeys.FeedLock(deckId)))
        {
            return await PlaceAsync(roster, groups, deckId, connectionId, language);
        }
    }

    // For a caller that holds the deck's feed lease. True when the connection is now placed in the language's group; false when
    // the change was skipped (timed out) or the connection is gone.
    public async Task<bool> PlaceAsync(IAudienceRoster roster, IGroupManager groups, string deckId, string connectionId, string language)
    {
        var generation = Begin(connectionId, language);
        var add = groups.AddToGroupAsync(connectionId, AudienceSlideGroups.Name(deckId, language));
        if (!await CompletedInTimeAsync(add))
        {
            logger.LogWarning("The group change for connection {ConnectionId} on deck {DeckId} timed out; skipped", connectionId, deckId);
            Abandon(connectionId, generation);
            _ = FinishAbandonedAsync(add, roster, groups, deckId, connectionId, language, generation);
            return false;
        }
        try
        {
            await add;
        }
        catch
        {
            End(connectionId, generation);
            await RemoveUnlessPlacedAsync(roster, groups, deckId, connectionId, language);
            throw;
        }
        End(connectionId, generation);
        var seat = await roster.ReadSeatAsync(connectionId);
        if (seat is null)
        {
            // The connection left the roster meanwhile: the add reached a group it must not stay in.
            await RemoveUnlessPlacedAsync(roster, groups, deckId, connectionId, language);
            return false;
        }
        if (seat.Placed is { } placed && placed != language && !await LeftOldGroupAsync(groups, deckId, connectionId, placed))
        {
            // Still in the old group, and the roster still says so: the next publish adds and removes again.
            return false;
        }
        if (await roster.PlaceAsync(connectionId, language, deckId) is null)
        {
            await RemoveUnlessPlacedAsync(roster, groups, deckId, connectionId, language);
            return false;
        }
        return true;
    }

    // Waits for the removal within the limit and awaits it, so a fault propagates. A removal still out at the limit is observed
    // (its later failure is logged) and reported as not done, so the placement is not committed over it.
    private async Task<bool> LeftOldGroupAsync(IGroupManager groups, string deckId, string connectionId, string placed)
    {
        var removal = groups.RemoveFromGroupAsync(connectionId, AudienceSlideGroups.Name(deckId, placed));
        if (!await CompletedInTimeAsync(removal))
        {
            logger.LogWarning("Taking connection {ConnectionId} out of its old group on deck {DeckId} timed out; placement not committed", connectionId, deckId);
            _ = ObserveAsync(removal, connectionId, deckId);
            return false;
        }
        await removal;
        return true;
    }

    private async Task ObserveAsync(Task removal, string connectionId, string deckId)
    {
        try
        {
            await removal;
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "The abandoned removal of connection {ConnectionId} from its old group on deck {DeckId} failed", connectionId, deckId);
        }
    }

    // Does not await a faulted task: a task that is complete at the limit is awaited by the caller.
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

    // A late completion, under the deck's feed lease so it is ordered with every placement of the deck.
    private async Task FinishAbandonedAsync(Task add, IAudienceRoster roster, IGroupManager groups, string deckId, string connectionId, string language, long generation)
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
        try
        {
            if (!Settle(connectionId, generation, language))
            {
                logger.LogDebug("The late add of connection {ConnectionId} on deck {DeckId} is left alone: a newer attempt aims at the same group", connectionId, deckId);
                return;
            }
            await using (await locks.AcquireAsync(LiveKeys.FeedLock(deckId)))
            {
                await RemoveUnlessPlacedAsync(roster, groups, deckId, connectionId, language);
            }
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "Taking connection {ConnectionId} out of the late group on deck {DeckId} failed", connectionId, deckId);
        }
    }

    // Under the lease: the connection leaves the group only when the shared roster does not place it there.
    private async Task RemoveUnlessPlacedAsync(IAudienceRoster roster, IGroupManager groups, string deckId, string connectionId, string language)
    {
        try
        {
            if ((await roster.ReadSeatAsync(connectionId))?.Placed == language)
            {
                return;
            }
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
            if (!_attempts.TryGetValue(connectionId, out var attempts))
            {
                _attempts[connectionId] = attempts = [];
            }
            attempts.Add(new Attempt(generation, language, false));
            return generation;
        }
    }

    // The attempt finished in time.
    private void End(string connectionId, long generation)
    {
        lock (_lock)
        {
            Remove(connectionId, generation);
        }
    }

    // The attempt timed out: it stays, marked, until its add completes.
    private void Abandon(string connectionId, long generation)
    {
        lock (_lock)
        {
            var attempts = _attempts[connectionId];
            var index = attempts.FindIndex(a => a.Generation == generation);
            attempts[index] = attempts[index] with { Abandoned = true };
        }
    }

    // An abandoned attempt has finished. False when a newer attempt that is still active aims at the same group: it commits
    // the group or cleans up after itself. Newer attempts stay recorded whatever happens to this one.
    private bool Settle(string connectionId, long generation, string language)
    {
        lock (_lock)
        {
            var newerActive = _attempts[connectionId].Any(a => a.Generation > generation && !a.Abandoned && a.Language == language);
            Remove(connectionId, generation);
            return !newerActive;
        }
    }

    private void Remove(string connectionId, long generation)
    {
        var attempts = _attempts[connectionId];
        attempts.RemoveAll(a => a.Generation == generation);
        if (attempts.Count == 0)
        {
            _attempts.Remove(connectionId);
        }
    }
}
