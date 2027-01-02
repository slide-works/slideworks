using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// A talk as the page gets it (SW-12 K5): its minutes, how many answered, and when its first read is marked (K6).
[TestFixture]
public class TalkViewsTests : PollTestFixture
{
    private readonly FakeTalkSource _polls = new();
    private readonly RecordingTalkReads _reads = new();

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<IPollTalkResults>(_polls).AddSingleton<ITalkReads>(_reads);

    [Test]
    public async Task View_WhenRoundsDiffer_ShouldAverageTheNewestOnly()
    {
        var poll = await SeedTalkAsync(joined: 4);
        _polls.Answer(poll.SessionId,
        [
            Item("twice", ("poll", 1), ("scales", 4)),
            Item("more-than-joined", ("wordCloud", 9)),
            Item("one", ("openText", 1)),
            Item("quiz", ("quiz", 0)),
            Item("qa", ("qa", 0)),
        ]);

        var view = await ViewAsync(poll);

        view.Joined.ShouldBe(4);
        view.AverageAnswered.ShouldBe(75);
    }

    [Test]
    public async Task View_WhenAQuestionsNewestRoundIsAQuiz_ShouldLeaveItOutOfTheAverage()
    {
        var poll = await SeedTalkAsync(joined: 4);
        _polls.Answer(poll.SessionId, [Item("turned", ("poll", 1), ("quiz", 4)), Item("one", ("poll", 3))]);

        var view = await ViewAsync(poll);

        view.AverageAnswered.ShouldBe(75);
    }

    [TestCase(8, 1, 13)]
    [TestCase(3, 1, 33)]
    [TestCase(3, 2, 67)]
    [TestCase(200, 1, 1)]
    public async Task View_WhenTheAverageIsNotWhole_ShouldRoundHalfUp(int joined, int answered, int percent)
    {
        var poll = await SeedTalkAsync(joined);
        _polls.Answer(poll.SessionId, [Item("one", ("poll", answered))]);

        var view = await ViewAsync(poll);

        view.AverageAnswered.ShouldBe(percent);
    }

    [Test]
    public async Task View_WhenItIsTheSampleTalk_ShouldGiveItsAverage()
    {
        var file = await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "talk-results.json"));
        var sample = JsonDocument.Parse(file).RootElement.GetProperty("talk");
        var poll = await SeedTalkAsync(sample.GetProperty("joined").GetInt32());
        _polls.Answer(poll.SessionId, [.. sample.GetProperty("questions").EnumerateArray().Select(q => Item(
            q.GetProperty("id").GetString()!,
            [.. q.GetProperty("rounds").EnumerateArray().Select(r => (r.GetProperty("type").GetString()!, r.GetProperty("answered").GetInt32()))]))]);

        var view = await ViewAsync(poll);

        view.AverageAnswered.ShouldBe(sample.GetProperty("averageAnswered").GetInt32());
    }

    [TestCase(0, "poll")]
    [TestCase(2, "quiz")]
    [TestCase(2, "qa")]
    public async Task View_WhenThereIsNothingToAverage_ShouldGiveNone(int joined, string type)
    {
        var poll = await SeedTalkAsync(joined);
        _polls.Answer(poll.SessionId, [Item("one", (type, 1))]);

        var view = await ViewAsync(poll);

        view.Questions.ShouldHaveSingleItem();
        view.AverageAnswered.ShouldBeNull();
    }

    [TestCase(20, 1)]
    [TestCase(89, 1)]
    [TestCase(90, 2)]
    [TestCase(2880, 48)]
    public async Task View_WhenTheTalkHasEnded_ShouldRoundItsMinutesAndMarkIt(int seconds, int minutes)
    {
        var poll = await SeedTalkAsync(joined: 0);
        Clock.Advance(TimeSpan.FromSeconds(seconds));
        await EndAsync(poll);
        Clock.Advance(TimeSpan.FromHours(1));

        var view = await ViewAsync(poll);

        (view.Live, view.Minutes).ShouldBe((false, minutes));
        _reads.Of(poll.SessionId).ShouldBe(1);
    }

    [Test]
    public async Task View_WhenTheTalkIsLive_ShouldRunToNowAndNotMarkIt()
    {
        var poll = await SeedTalkAsync(joined: 0);
        // The host's clock stood still while the talk went live.
        var startedAt = Clock.GetUtcNow();
        Clock.Advance(TimeSpan.FromSeconds(150));

        var view = await ViewAsync(poll);

        await using var scope = Factory.Services.CreateAsyncScope();
        view.StartedOn.ShouldBe(scope.ServiceProvider.GetRequiredService<IDisplayDates>().Format(startedAt));
        (view.Id, view.Live, view.Minutes).ShouldBe((poll.SessionId.ToString(), true, 3));
        _reads.Of(poll.SessionId).ShouldBe(0);
    }

    [Test]
    public async Task View_WhenTheTalkEndsDuringTheRead_ShouldNotMarkIt()
    {
        var poll = await SeedTalkAsync(joined: 0);
        _polls.Answer(poll.SessionId, async () =>
        {
            await EndAsync(poll);
            return [];
        });

        var during = await ViewAsync(poll);
        var markedDuring = _reads.Of(poll.SessionId);
        _polls.Forget(poll.SessionId);
        var after = await ViewAsync(poll);

        (during.Live, markedDuring).ShouldBe((true, 0));
        (after.Live, _reads.Of(poll.SessionId)).ShouldBe((false, 1));
    }

    [Test]
    public async Task View_WhenASourceThrows_ShouldFailAndNotMarkIt()
    {
        var poll = await SeedTalkAsync(joined: 0);
        await EndAsync(poll);
        _polls.Answer(poll.SessionId, () => throw new InvalidOperationException("the source failed"));

        var failed = await Should.ThrowAsync<InvalidOperationException>(() => ViewAsync(poll));
        var markedAfterTheFailure = _reads.Of(poll.SessionId);
        _polls.Forget(poll.SessionId);
        await ViewAsync(poll);

        failed.Message.ShouldBe("the source failed");
        (markedAfterTheFailure, _reads.Of(poll.SessionId)).ShouldBe((0, 1));
    }

    [Test]
    public async Task View_WhenTheReadIsRefused_ShouldNotMarkIt()
    {
        var poll = await SeedTalkAsync(joined: 0);
        await EndAsync(poll);
        var other = await SeedTalkAsync(joined: 0);
        await EndAsync(other);
        using var shared = await SharingApi.PutAsync(Client, poll.DeckId, new { level = "link", people = Array.Empty<object>() });
        shared.EnsureSuccessStatusCode();
        using var reader = ClientFor(TestUser.NewApproved());

        using var forbidden = await reader.GetAsync($"/api/decks/{poll.DeckId}/results/{poll.SessionId}");
        using var notFound = await Client.GetAsync($"/api/decks/{poll.DeckId}/results/{other.SessionId}");
        var markedWhenRefused = _reads.Of(poll.SessionId) + _reads.Of(other.SessionId);
        using var allowed = await Client.GetAsync($"/api/decks/{poll.DeckId}/results/{poll.SessionId}");

        (forbidden.StatusCode, notFound.StatusCode, allowed.StatusCode)
            .ShouldBe((HttpStatusCode.Forbidden, HttpStatusCode.NotFound, HttpStatusCode.OK));
        (markedWhenRefused, _reads.Of(poll.SessionId)).ShouldBe((0, 1));
    }

    private static ResultItem Item(string id, params (string Type, int Answered)[] rounds)
        => new(id, false, 1, id, false, false, [.. rounds.Select((r, index) => new ResultRound(
            DateTimeOffset.UnixEpoch.AddMinutes(index),
            new TalkRound($"{id}-{index}", 0, r.Type, "Which?", false, r.Answered, new RoundAnswers.Choices([]))))]);

    private async Task<SeededPoll> SeedTalkAsync(int joined)
    {
        var poll = await SeedPollAsync();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.AddRange(Enumerable.Range(1, joined)
            .Select(n => new AudienceJoin { SessionId = poll.SessionId, GuestId = $"guest-{n}", JoinedAt = Clock.GetUtcNow() }));
        await db.SaveChangesAsync();
        return poll;
    }

    private async Task EndAsync(SeededPoll poll)
        => (await Client.DeleteAsync($"/api/decks/{poll.DeckId}/live")).EnsureSuccessStatusCode();

    private async Task<TalkView> ViewAsync(SeededPoll poll)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ITalkViews>().ReadAsync(poll.DeckId, poll.SessionId, CancellationToken.None);
    }
}
