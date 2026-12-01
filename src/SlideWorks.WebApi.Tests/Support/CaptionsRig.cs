using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support;

// The captions room and history over the in-memory live primitives, as a unit test builds them: the signals the room sends reach
// everything subscribed to Signals, as on one pod.
public sealed class CaptionsRig : IDisposable
{
    public CaptionsRig(TimeProvider? clock = null)
    {
        Store = new InMemoryLiveStore(clock ?? TimeProvider.System);
        Signals = new InMemoryPodSignals(new PodSignalHandlers(NullLogger<PodSignalHandlers>.Instance));
        Room = new CaptionsRoom(Store, Signals, new InMemoryLivePods());
        History = new CaptionHistory(Room, Store);
        Gate = new CaptionsDeckGate(new InMemoryLiveLocks(TimeProvider.System, LiveLockTiming.Default));
    }

    public InMemoryLiveStore Store { get; }

    public InMemoryPodSignals Signals { get; }

    public CaptionsRoom Room { get; }

    public CaptionHistory History { get; }

    public CaptionsDeckGate Gate { get; }

    public void Dispose() => Room.Dispose();
}
