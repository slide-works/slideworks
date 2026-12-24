using SlideWorks.WebApi.Features.TeamDirectory.Runs;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

[TestFixture]
public class SyncDueTests
{
    private static readonly IReadOnlyList<TimeOnly> TWICE = [new(6, 0), new(18, 0)];

    private static readonly IReadOnlyList<TimeOnly> MIDNIGHT = [new(0, 0)];

    private static readonly DateTimeOffset TODAY = new(TimeProvider.System.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero);

    // Hours from today's midnight.
    private static DateTimeOffset At(double hours) => TODAY.AddHours(hours);

    [Test]
    public void IsDue_WhenThereIsNoScheduledRun_ShouldBeTrue()
    {
        SyncDue.IsDue(At(12), TWICE, null).ShouldBeTrue();
    }

    [TestCase(6, 6, false)]
    [TestCase(17.999, 6, false)]
    [TestCase(18, 6, true)]
    [TestCase(29, 18, false)]
    [TestCase(30, 18, true)]
    [TestCase(5, -6, false)]
    [TestCase(5, -7, true)]
    [TestCase(80, 6, true)]
    public void IsDue_WhenATimeHasPassedSinceTheNewestStart_ShouldBeTrue(double now, double started, bool due)
    {
        SyncDue.IsDue(At(now), TWICE, At(started)).ShouldBe(due);
    }

    [Test]
    public void IsDue_WhenTheScheduleIsMidnight_ShouldTurnOverWithTheDay()
    {
        var started = At(0);

        SyncDue.IsDue(At(24).AddTicks(-1), MIDNIGHT, started).ShouldBeFalse();
        SyncDue.IsDue(At(24), MIDNIGHT, started).ShouldBeTrue();
        SyncDue.IsDue(At(24), MIDNIGHT, At(24)).ShouldBeFalse();
        SyncDue.Next(At(24), MIDNIGHT).ShouldBe(At(48));
        SyncDue.Next(At(24).AddTicks(-1), MIDNIGHT).ShouldBe(At(24));
    }

    [TestCase(0, 6)]
    [TestCase(6, 18)]
    [TestCase(12, 18)]
    [TestCase(18, 30)]
    [TestCase(23, 30)]
    public void Next_WhenAsked_ShouldBeTheFirstTimeAfterNow(double now, double next)
    {
        SyncDue.Next(At(now), TWICE).ShouldBe(At(next));
    }
}
