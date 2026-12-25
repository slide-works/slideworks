using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

public class CallClockTests
{
    [Test]
    public void Left_WhenTimePasses_ShouldCountDownFromFiftySecondsToZero()
    {
        var time = new FakeTimeProvider();
        var clock = new CallClock(time);

        clock.Left().ShouldBe(TimeSpan.FromSeconds(50));
        time.Advance(TimeSpan.FromSeconds(20));
        clock.Left().ShouldBe(TimeSpan.FromSeconds(30));
        time.Advance(TimeSpan.FromSeconds(40));
        clock.Left().ShouldBe(TimeSpan.Zero);
    }
}
