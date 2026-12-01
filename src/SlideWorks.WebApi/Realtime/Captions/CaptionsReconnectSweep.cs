using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Captions;

// Turns a room that has been Reconnecting for GRACE off (L1, L2), and moves a room whose speaker's pod died to Reconnecting.
//
// The room stores its deadline (ReconnectDeadlineMs, wall-clock ms), so the countdown survives a pod change. Two things act on it:
// - Watch, called by the hub on the pod that saw the speaker's connection drop, starts a one-shot TimeProvider timer per deck
//   that fires GRACE later;
// - SweepAsync, run on every pod every 30 s by CaptionsSweepHost, covers what no timer does (the pod that held the timer died, or
//   the speaker's pod died with no disconnect seen) over the decks listed in captions:decks.
// Either turns a room off only under the deck's lock, when the room is still the same run and still Reconnecting and its stored
// deadline has passed: a speaker who rejoined and set the room again has moved it on, and a timer left over from an earlier drop
// (on this pod or another) finds a later deadline and does nothing.
[RegisterSingleton(Concrete = true)]
public sealed class CaptionsReconnectSweep(
    ICaptionsRoom room,
    IAudienceEvents events,
    ICaptionsDeckGate gate,
    ILivePods pods,
    TimeProvider clock,
    ILogger<CaptionsReconnectSweep> logger) : IDisposable
{
    public static readonly TimeSpan GRACE = TimeSpan.FromMinutes(10);

    private readonly Dictionary<string, (ITimer Timer, long Generation)> _timers = new(StringComparer.Ordinal);
    private readonly Lock _lock = new();
    private long _generation;

    // The room as Reconnecting, with a fresh deadline GRACE from now.
    public CaptionsRoomState Reconnecting(CaptionsRoomState current)
        => current with { State = CaptionsRunState.Reconnecting, PausedBy = null, ReconnectDeadlineMs = NowMs() + (long)GRACE.TotalMilliseconds };

    // Starts the countdown for this deck's run, replacing one that is running.
    public void Watch(string deckId, Guid runId)
    {
        lock (_lock)
        {
            Remove(deckId);
            var generation = ++_generation;
            _timers[deckId] = (clock.CreateTimer(state => _ = FireAsync(deckId, runId, generation), null, GRACE, Timeout.InfiniteTimeSpan), generation);
        }
    }

    // Stops the countdown: the room moved on from Reconnecting.
    public void Cancel(string deckId)
    {
        lock (_lock)
        {
            Remove(deckId);
        }
    }

    // A timer that fired is spent whatever it found: it drops its own entry, and only its own, so a countdown that replaced it
    // (a later drop) stays, and a room that resumed on another pod leaves no entry behind here.
    private async Task FireAsync(string deckId, Guid runId, long generation)
    {
        try
        {
            await TurnOffAsync(deckId, runId);
        }
        finally
        {
            lock (_lock)
            {
                if (_timers.TryGetValue(deckId, out var entry) && entry.Generation == generation)
                {
                    Remove(deckId);
                }
            }
            logger.LogDebug("The captions countdown of deck {DeckId} is spent", deckId);
        }
    }

    // Under _lock.
    private void Remove(string deckId)
    {
        if (_timers.Remove(deckId, out var old))
        {
            old.Timer.Dispose();
        }
    }

    public async Task TurnOffAsync(string deckId, Guid runId)
    {
        try
        {
            await using (await gate.LockAsync(deckId))
            {
                var current = await room.CurrentAsync(deckId);
                if (current.State != CaptionsRunState.Reconnecting || current.RunId != runId || !DeadlinePassed(current))
                {
                    return;
                }
                await OffAsync(deckId, current);
            }
        }
        catch (Exception e)
        {
            logger.LogError(e, "The captions sweep failed for deck {DeckId}", deckId);
        }
    }

    // One pass over every deck with a room, on this pod. Public so a test can run it without waiting for the host's timer.
    public async Task SweepAsync()
    {
        foreach (var deckId in await room.DecksAsync())
        {
            try
            {
                await using (await gate.LockAsync(deckId))
                {
                    await SweepDeckAsync(deckId);
                }
            }
            catch (Exception e)
            {
                logger.LogError(e, "The captions sweep failed for deck {DeckId}", deckId);
            }
        }
    }

    public void Dispose()
    {
        lock (_lock)
        {
            foreach (var (timer, _) in _timers.Values)
            {
                timer.Dispose();
            }
            _timers.Clear();
        }
    }

    private async Task SweepDeckAsync(string deckId)
    {
        var current = await room.CurrentAsync(deckId);
        if (current.State == CaptionsRunState.Off)
        {
            // Listed but gone (its entry lapsed): drop the listing.
            await room.SetAsync(deckId, current);
        }
        else if (current.State == CaptionsRunState.Reconnecting)
        {
            if (DeadlinePassed(current))
            {
                await OffAsync(deckId, current);
            }
        }
        else if (current.SpeakerPodId is { } podId && !(await pods.AliveAsync([podId])).Contains(podId))
        {
            var reconnecting = await room.SetAsync(deckId, Reconnecting(current));
            Watch(deckId, reconnecting.RunId);
            await events.PublishAsync(reconnecting.ToEvent(deckId));
        }
    }

    // Under the deck's lock, with the state read under it: the tombstone is written against that version, so a lease that lapsed
    // while this pod was paused cannot wipe a newer room (C5); a refusal throws LiveUnavailableException.
    private async Task OffAsync(string deckId, CaptionsRoomState current)
    {
        Cancel(deckId);
        await events.PublishAsync((await room.SetAsync(deckId, CaptionsRoomState.Off with { Version = current.Version })).ToEvent(deckId));
    }

    private bool DeadlinePassed(CaptionsRoomState current) => current.ReconnectDeadlineMs is not { } deadline || NowMs() >= deadline;

    private long NowMs() => clock.GetUtcNow().ToUnixTimeMilliseconds();
}
