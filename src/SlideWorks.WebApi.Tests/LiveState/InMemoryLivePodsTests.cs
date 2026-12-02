using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
public class InMemoryLivePodsTests : LivePodsContract
{
    protected override ILivePods Pods { get; } = new InMemoryLivePods();

    [Test]
    public async Task Alive_WhenInMemory_ShouldOnlyListThisPod()
    {
        var other = new InMemoryLivePods();

        var alive = await Pods.AliveAsync([Pods.Id, other.Id]);

        alive.ShouldBe([Pods.Id]);
    }
}
