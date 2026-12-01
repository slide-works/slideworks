using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
public class InMemoryLiveLocksTests : LiveLocksContract
{
    protected override ILiveLocks CreateLocks(LiveLockTiming timing) => new InMemoryLiveLocks(Clock, timing);
}
