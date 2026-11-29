using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// Turns a room that has been Reconnecting for GRACE off (L1, L2). The hub calls Watch when the speaker's connection drops;
// a one-shot TimeProvider timer per deck then fires GRACE later. The room is turned off only if it is still the same run and
// still Reconnecting: a speaker who rejoined and set the room again has moved it on, and the timer finds nothing to do.
[RegisterSingleton(Concrete = true)]
public sealed class CaptionsReconnectSweep(
    ICaptionsRoom room,
    IAudienceEvents events,
    ICaptionsDeckGate gate,
    TimeProvider clock,
    ILogger<CaptionsReconnectSweep> logger) : IDisposable
{
    public static readonly TimeSpan GRACE = TimeSpan.FromMinutes(10);

    private readonly Dictionary<string, ITimer> _timers = new(StringComparer.Ordinal);
    private readonly Lock _lock = new();

    // Starts the countdown for this deck's run, replacing one that is running.
    public void Watch(string deckId, Guid runId)
    {
        lock (_lock)
        {
            _timers.Remove(deckId, out var old);
            old?.Dispose();
            _timers[deckId] = clock.CreateTimer(state => _ = TurnOffAsync(deckId, runId), null, GRACE, Timeout.InfiniteTimeSpan);
        }
    }

    // Stops the countdown: the room moved on from Reconnecting.
    public void Cancel(string deckId)
    {
        lock (_lock)
        {
            _timers.Remove(deckId, out var old);
            old?.Dispose();
        }
    }

    public async Task TurnOffAsync(string deckId, Guid runId)
    {
        try
        {
            await using (await gate.LockAsync(deckId))
            {
                var current = room.Current(deckId);
                if (current.State != CaptionsRunState.Reconnecting || current.RunId != runId)
                {
                    return;
                }
                Cancel(deckId);
                await events.PublishAsync(room.Set(deckId, CaptionsRoomState.Off).ToEvent(deckId));
            }
        }
        catch (Exception e)
        {
            logger.LogError(e, "The captions sweep failed for deck {DeckId}", deckId);
        }
    }

    public void Dispose()
    {
        lock (_lock)
        {
            foreach (var timer in _timers.Values)
            {
                timer.Dispose();
            }
            _timers.Clear();
        }
    }
}
