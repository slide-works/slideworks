using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// A phone's reads restamp a quiz's times, over an activity composed earlier: the join (the feed's and the hub's cached
// state) and GET …/poll.
[TestFixture]
public class QuizRestampTests : PollTestFixture
{
    private FakeAudienceActivity Activity => Factory.Services.GetRequiredService<FakeAudienceActivity>();

    protected override void ConfigurePollServices(IServiceCollection services) => FakeAudienceActivity.AddTo(services);

    [Test]
    public async Task Join_WhenReadLater_ShouldRestampTheQuiz()
    {
        var seeded = await SeedPollAsync();
        var composed = Clock.GetUtcNow().ToUnixTimeMilliseconds();
        Activity.Set(seeded.Code, seeded.DeckId, Ready(composed));
        await RefreshAudienceAsync(seeded.DeckId);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        Clock.Advance(TimeSpan.FromSeconds(1));

        var hub = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", seeded.Code);
        var page = await (await guest.GetPathAsync($"/api/join/{seeded.Code}")).Content.ReadFromJsonAsync<JsonElement>();
        var poll = await (await guest.GetPollAsync(seeded.Code)).Content.ReadFromJsonAsync<JsonElement>();

        // And a state sent to the room, which only the feed restamps.
        await RefreshAudienceAsync(seeded.DeckId);
        var sent = await guest.NextAudienceAsync();

        foreach (var activity in new[] { sent.GetProperty("activity"), hub.GetProperty("activity"), page.GetProperty("state").GetProperty("activity"), poll.GetProperty("activity") })
        {
            activity.GetProperty("quiz").GetProperty("now").GetInt64().ShouldBe(composed + 1000);
            activity.GetProperty("quiz").GetProperty("opensInMs").GetInt32().ShouldBe(2000);
        }
    }

    private static PollActivity Ready(long now) => new(null, 1, PollPhase.Draft, "", [], PollPick.One, null, PollResults.AfterClose, false, null,
        Quiz: new QuizActivity(Guid.NewGuid().ToString(), QuizStage.Question, QuizScoringMode.Speed, 20, 3, 1, "pick", QuizPhase.Ready, 3000, 0, now));
}
