using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Polls;

// SW-4's registry tells this about every accepted change to a presentation (P10); it runs the arrival rule (V4) for the
// presenter's position. The registry notifies after it releases its per-deck lock, and changes come from several
// connections at once (presenter window, phone remote, HTTP) on several pods, so states can land here out of order. The state
// passed in is therefore only a signal for the deck, as it is for AudienceFeed: under the lock poll-arrival:<deck id>
// (ILiveLocks), each turn reads the position the registry holds now (IPresentations.GetAsync) and hands that slide to
// IPollArrival, so arrivals for one deck run one at a time across pods and each acts on the position as it is when its turn
// comes. The last notification after the last move always reads that move, so the rule converges on the presenter's actual
// slide. No presentation (expired, or dropped by a restart) does nothing.
//
// Lock order: arrival lock, then the feed's lock (IPolls calls IAudienceRelay.RefreshAsync) and the publisher's lock, then
// the registry's per-deck lock (GetAsync, also under the feed's compose). Nothing may take the arrival lock while holding the
// feed's lock, the publisher's lock or the registry's lock: only the registry's observer loop takes it, outside its lock,
// and IPolls, the feed and the publisher never notify presentation observers. Keep it that way, or two decks' moves can
// deadlock.
//
// Order among observers: the registry calls this and AudienceRelayObserver in the container's registration order, which
// nothing pins. Either order is correct: every IPolls phase change refreshes the audience state, so guests converge.
//
// A singleton because it is an observer, so the per-request seam and the registry (which takes the observers in its own
// constructor) are resolved through a scope per call. The registry awaits observers inline: this never throws into it. A
// failure the arrival rule does not expect, a LiveUnavailableException included, is logged here as an error and dropped, so
// the presenter's move still lands; the next state for the deck tries again. The lease is released on every path.
//
// Whether the presenter moved onto the slide is worked out here, from the slide last handed to the arrival rule for the deck,
// kept in poll-arrival:<deck id> and written back only with CompareAndSetVersionAsync on the version read under the lease (a refused
// write throws LiveUnavailableException, so the arrival rule does not run on a position another pod has since recorded). The
// first position seen for a deck (after a restart, say) counts as not moved, so a restart never reopens a poll the presenter
// closed. A deck without a presentation is recorded as a tombstone (no slide), by the same compare-and-set.
//
// The version that write returns is this arrival's generation. The arrival rule applies its automatic open or close only while
// the recorded state still has that version (IPollArrival's isCurrent), so an arrival whose lease lapsed, and that finishes
// after another pod recorded a newer position, does nothing: it can neither close the newer slide's poll nor reopen one the
// presenter closed by hand since. No movement is synthesised for the newer arrival; it works out its own from what it read.
[RegisterSingleton(For = typeof(IPresentationObserver), OfCollection = true)]
public sealed class PollArrivalObserver(
    IServiceScopeFactory scopes,
    ILiveLocks locks,
    ILiveStore store,
    ILogger<PollArrivalObserver> logger) : IPresentationObserver
{
    public async Task OnChangedAsync(PresentationState state)
    {
        try
        {
            await using var lease = await locks.AcquireAsync(LiveKeys.PollArrivalLock(state.DeckId));
            await ArriveAsync(state.DeckId);
        }
        catch (Exception e)
        {
            logger.LogError(e, "The poll arrival rule failed for deck {DeckId}", state.DeckId);
        }
    }

    private async Task ArriveAsync(string deckId)
    {
        await using var scope = scopes.CreateAsyncScope();
        var key = LiveKeys.PollArrival(deckId);
        var stored = await store.GetAsync<ArrivalState>(key);
        var version = stored?.Version ?? 0;
        if (await scope.ServiceProvider.GetRequiredService<IPresentations>().GetAsync(deckId) is not { } current)
        {
            if (stored?.Value.Slide is not null)
            {
                await WriteAsync(key, version, new ArrivalState(null), deckId);
            }
            return;
        }
        var moved = stored?.Value.Slide is { } last && last != current.Slide;
        var generation = await WriteAsync(key, version, new ArrivalState(current.Slide), deckId);
        // The lease can lapse while the arrival runs (a paused pod), and another pod then records and applies a newer position,
        // and the presenter may press Open or Close on it, before this one's effect lands. The generation fences this arrival:
        // it applies its automatic open or close only while the record still carries the generation it wrote, so a stale arrival
        // that finishes late does nothing, and the newer arrival's own turn is the one that acts. Nothing is replayed.
        await scope.ServiceProvider.GetRequiredService<IPollArrival>().ArrivedAsync(deckId, current.Slide, moved,
            async () => (await store.GetAsync<ArrivalState>(key))?.Version == generation);
    }

    // Writes with the version read under the lease and returns the version written (never old + 1: versions are global).
    private async Task<long> WriteAsync(string key, long version, ArrivalState value, string deckId)
    {
        var written = await store.CompareAndSetVersionAsync(key, version, value, LiveKeys.AreaTtl);
        return written != 0
            ? written
            : throw new LiveUnavailableException($"The poll arrival state of deck {deckId} changed on another pod while this call held its lock.", null);
    }

    private sealed record ArrivalState(int? Slide);
}
