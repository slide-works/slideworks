using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// The next deadline the poll source names (SW-11 C1). The rounds are seeded on the host's own clock, which doesn't move.
[TestFixture]
public class PollDeadlineSourceTests : PollTestFixture
{
    [Test]
    public async Task Next_WhenARoundStaysOverdue_ShouldNameTheDeadlineStillToCome()
    {
        var overdue = await SeedPollAsync();
        var stuck = await Rows.RoundAsync(overdue.SlideId, overdue.SessionId);
        var coming = await SeedPollAsync();
        var next = await Rows.RoundAsync(coming.SlideId, coming.SessionId);
        await Rows.LimitAsync(next.Id, 10_000, Clock.GetUtcNow().AddSeconds(1));
        var source = Factory.Services.GetServices<IRoundDeadlineSource>().OfType<PollDeadlineSource>().Single();
        // The run finds nothing due; the round is left overdue after it, as one that failed to close is.
        var now = Clock.GetUtcNow();
        await source.RunDueAsync(now);
        await Rows.LimitAsync(stuck.Id, 10_000, now.AddMinutes(-1));

        var deadline = await source.NextAsync();

        deadline.ShouldBe(now.AddSeconds(1) + RoundDeadlines.Grace);
    }
}
