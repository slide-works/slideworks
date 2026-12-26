using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// The clock's now in an audience state is the moment of sending, whenever the state was composed. The activity is a
// double whose clock is old from the start, as a composed state that has waited is.
[TestFixture]
public class AudienceFeedClockTests : PollTestFixture
{
    private const int LIMIT_MS = 60_000;

    protected override void ConfigurePollServices(IServiceCollection services) => FakeAudienceActivity.AddTo(services);

    private FakeAudienceActivity Activity => Factory.Services.GetRequiredService<FakeAudienceActivity>();

    [Test]
    public async Task Send_WhenACachedStateGoesOutAgain_ShouldCarryTheTimeOfSending()
    {
        var (poll, closesAt) = await LiveWithAnOldClockAsync();
        var first = await ClockOfJoinAsync(poll.Code);

        Clock.Advance(TimeSpan.FromSeconds(10));
        var again = await ClockOfJoinAsync(poll.Code);

        first.Now.ShouldBe(Clock.GetUtcNow().AddSeconds(-10).ToUnixTimeMilliseconds());
        again.ShouldBe(first with { Now = Clock.GetUtcNow().ToUnixTimeMilliseconds() });
        again.ClosesAt.ShouldBe(closesAt);
    }

    [Test]
    public async Task Send_WhenAStateIsPushedOrJoined_ShouldCarryTheTimeOfSending()
    {
        var (poll, _) = await LiveWithAnOldClockAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        Clock.Advance(TimeSpan.FromSeconds(3));
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", poll.Code);
        var joinedAt = Clock.GetUtcNow();

        Clock.Advance(TimeSpan.FromSeconds(7));
        await RefreshAudienceAsync(poll.DeckId);
        var pushed = await guest.NextAudienceAsync();

        ClockIn(joined).Now.ShouldBe(joinedAt.ToUnixTimeMilliseconds());
        ClockIn(pushed).Now.ShouldBe(Clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    // A live poll deck whose activity carries a clock stamped a minute ago.
    private async Task<(SeededPoll Poll, long ClosesAt)> LiveWithAnOldClockAsync()
    {
        var poll = await SeedPollAsync();
        var closesAt = Clock.GetUtcNow().AddSeconds(40).ToUnixTimeMilliseconds();
        var stale = new RoundClock(closesAt, LIMIT_MS, Clock.GetUtcNow().AddMinutes(-1).ToUnixTimeMilliseconds());
        Activity.Set(poll.Code, poll.DeckId, new PollActivity(Guid.NewGuid().ToString(), 1, PollPhase.Open, "Which?", ["One", "Two"], PollPick.One, null, PollResults.Live, true, null, Clock: stale));
        await RefreshAudienceAsync(poll.DeckId);
        return (poll, closesAt);
    }

    private async Task<RoundClock> ClockOfJoinAsync(string code)
    {
        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{code}");
        return ClockIn(view.GetProperty("state"));
    }

    private static RoundClock ClockIn(JsonElement state)
        => state.GetProperty("activity").GetProperty("clock").Deserialize<RoundClock>(JsonSerializerOptions.Web)!;
}
