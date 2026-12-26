using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// The time limit's columns: a poll's LimitSeconds and a round's LimitMs and ClosesAt.
[TestFixture]
public class RoundClockDataTests : PollTestFixture
{
    [Test]
    public async Task Limit_WhenStored_ShouldReadBack()
    {
        var poll = await SeedPollAsync();
        var closesAt = Clock.GetUtcNow().AddSeconds(90);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Limit = 90 });
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.LimitAsync(round.Id, 100_000, closesAt);
        var openId = await SeedOpenRoundAsync(poll, 30_000, closesAt);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var settings = await scope.ServiceProvider.GetRequiredService<PollRows>().SettingsAsync(poll.SlideId);
        var stored = await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round.Id);
        var open = await db.OpenRounds.AsNoTracking().SingleAsync(r => r.Id == openId);

        settings!.Limit.ShouldBe(90);
        (stored.LimitMs, stored.ClosesAt).ShouldBe((100_000, closesAt));
        (open.LimitMs, open.ClosesAt).ShouldBe((30_000, closesAt));
    }

    private async Task<Guid> SeedOpenRoundAsync(SeededPoll poll, int limitMs, DateTimeOffset closesAt)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var response = new OpenResponse { Id = Guid.NewGuid(), DeckId = poll.DeckId, SlideId = poll.SlideId, Kind = OpenResponseKind.WordCloud };
        var round = new OpenRound { Id = Guid.NewGuid(), OpenResponseId = response.Id, SessionId = poll.SessionId, Number = 1, OpenedAt = Clock.GetUtcNow(), LimitMs = limitMs, ClosesAt = closesAt };
        db.OpenResponses.Add(response);
        db.OpenRounds.Add(round);
        await db.SaveChangesAsync();
        return round.Id;
    }
}
