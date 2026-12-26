using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// A poll with a time limit (SW-11 C1, C2) through the presenter's and the guest's routes: when a round gets its clock,
// which answers count, and adding time. The host's clock moves only when a test moves it.
[TestFixture]
[CancelAfter(120000)]
public class PollLimitTests : PollTestFixture
{
    private const int LIMIT = 10;

    private const int LIMIT_MS = LIMIT * 1000;

    private static readonly TimeSpan MILLISECOND = TimeSpan.FromMilliseconds(1);

    private readonly TurnProbe _probe = new();

    private Action? _beforeCommit;

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        services.AddSingleton<IRoundDeadlineSource>(_probe);
        FakeRoundDeadlines.AddTo(services);
        var registered = services.Last(d => d.ServiceType == typeof(IRoundAnswerWriter));
        services.Remove(registered);
        services.AddSingleton<IRoundAnswerWriter>(provider => new LateCommitWriter(provider.GetRequiredService<AnswerWriter>(), () => _beforeCommit?.Invoke()));
    }

    [TearDown]
    public void CommitAtOnce() => _beforeCommit = null;

    [Test]
    public async Task Open_WhenThePollHasALimit_ShouldStartItsClock()
    {
        var poll = await SeedWithLimitAsync();

        var control = await ActAsync(poll, "open");

        ClockOf(control).ShouldBe((At(TimeSpan.FromSeconds(LIMIT)), LIMIT_MS));
    }

    // The service is told after each change to a deadline, so it doesn't sleep past one; without a limit there is none.
    [TestCase(true, 3)]
    [TestCase(false, 0)]
    public async Task Act_WhenARoundWithALimitOpensGetsTimeOrCloses_ShouldTellTheDeadlines(bool limited, int told)
    {
        var poll = limited ? await SeedWithLimitAsync() : await SeedPollAsync();
        var deadlines = Factory.Services.GetRequiredService<FakeRoundDeadlines>();
        var before = deadlines.Changes;

        await ActAsync(poll, "open");
        if (limited)
        {
            await ActAsync(poll, "time", new { seconds = 10 });
        }
        await ActAsync(poll, "close");

        (deadlines.Changes - before).ShouldBe(told);
    }

    [Test]
    public async Task Answer_WhenItArrivedInTimeButCommitsLate_ShouldCount()
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        await using var guest = await JoinAsync(poll);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT) - TimeSpan.FromMilliseconds(100));
        // The request is in; its group commits 300 ms after the round ran out.
        _beforeCommit = () => Clock.Advance(TimeSpan.FromMilliseconds(400));

        using var answered = await guest.AnswerAsync(poll.Code, new AnswerRequest(round, [1], 0));
        await AdvanceAsync(TimeSpan.FromSeconds(2));

        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
        var closed = await RoundAsync(round);
        closed.ClosedAt.ShouldNotBeNull();
        closed.Final.ShouldNotBeNull().Counts.ShouldBe([0, 1, 0]);
    }

    [Test]
    public async Task Answer_WhenItArrivesAsTheTimeRunsOut_ShouldCount()
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        await using var guest = await JoinAsync(poll);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT));

        using var answered = await guest.AnswerAsync(poll.Code, new AnswerRequest(round, [1], 0));

        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [TestCase(0)]
    [TestCase(3)]
    public async Task Answer_WhenItArrivedLate_ShouldSayLateEvenBeforeTheRoundCloses(int revision)
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        await using var guest = await JoinAsync(poll);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT) + MILLISECOND);

        using var answered = await guest.AnswerAsync(poll.Code, new AnswerRequest(round, [1], revision));
        var body = await answered.Content.ReadFromJsonAsync<JsonElement>();

        answered.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        body.GetProperty("error").GetString().ShouldBe("stale");
        body.GetProperty("late").GetBoolean().ShouldBeTrue();
        body.GetProperty("current").GetProperty("activity").GetProperty("phase").GetString().ShouldBe("open");
        (await RoundAsync(round)).ClosedAt.ShouldBeNull();
        (await AnswersAsync(round)).ShouldBe(0);
    }

    [Test]
    public async Task Answer_WhenAQuestionsAnswerArrivedLate_ShouldSayLate()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await Rows.LimitAsync(question.Round.Id, LIMIT_MS, Clock.GetUtcNow().AddSeconds(LIMIT));
        await using var guest = await JoinAsync(question.Slide);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT) + MILLISECOND);

        using var answered = await guest.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 3, 4 }, revision = 0 });
        var body = await answered.Content.ReadFromJsonAsync<JsonElement>();

        answered.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        body.GetProperty("late").GetBoolean().ShouldBeTrue();
        (await AnswersAsync(question.RoundId)).ShouldBe(0);
    }

    [Test]
    public async Task Answer_WhenTheRoundHasClosedOnTime_ShouldSayLate()
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        await using var guest = await JoinAsync(poll);
        await AdvanceAsync(TimeSpan.FromSeconds(LIMIT + 2));

        using var answered = await guest.AnswerAsync(poll.Code, new AnswerRequest(round, [1], 0));
        var body = await answered.Content.ReadFromJsonAsync<JsonElement>();

        answered.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        body.GetProperty("late").GetBoolean().ShouldBeTrue();
    }

    [TestCase(0)]
    [TestCase(LIMIT + 2)]
    public async Task Answer_WhenTheRoundWasClosedByHandInTime_ShouldNotSayLate(int secondsLater)
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        await using var guest = await JoinAsync(poll);
        await ActAsync(poll, "close");
        Clock.Advance(TimeSpan.FromSeconds(secondsLater));

        using var answered = await guest.AnswerAsync(poll.Code, new AnswerRequest(round, [1], 0));
        var body = await answered.Content.ReadFromJsonAsync<JsonElement>();

        answered.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        body.TryGetProperty("late", out _).ShouldBeFalse();
    }

    // The writer's own check, inside its commit: one group's in-time and late answers, and a caller with no arrival time,
    // as Q&A's, which has no end.
    [Test]
    public async Task Replace_WhenTheRoundRanOut_ShouldRefuseOnlyTheAnswersThatArrivedAfter()
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        var end = Clock.GetUtcNow().AddSeconds(LIMIT);
        var target = new PollRoundRef(poll.DeckId, PollKind.Slide, poll.Slide, poll.SlideId, poll.SessionId.ToString(), round, 3);
        var writer = Factory.Services.GetRequiredService<AnswerWriter>();

        var results = await Task.WhenAll(
            writer.ReplaceAsync(target, "in-time", [0], 0, arrived: end),
            writer.ReplaceAsync(target, "late", [0], 0, arrived: end + MILLISECOND),
            writer.ReplaceAsync(target, "no-arrival", [0], 0));

        results[0].ShouldBeOfType<RoundWrite.Written>();
        results[1].ShouldBeOfType<RoundWrite.Late>();
        results[2].ShouldBeOfType<RoundWrite.Written>();
        (await AnswersAsync(round)).ShouldBe(2);
    }

    [Test]
    public async Task Reopen_ShouldStartTheFullLimitAgain()
    {
        var poll = await SeedWithLimitAsync();
        await ActAsync(poll, "open");
        await ActAsync(poll, "time", new { seconds = 10 });
        Clock.Advance(TimeSpan.FromSeconds(4));
        var closed = await ActAsync(poll, "close");
        Clock.Advance(TimeSpan.FromMinutes(1));

        await using var scope = Factory.Services.CreateAsyncScope();
        var reopened = await scope.ServiceProvider.GetRequiredService<IPolls>().ReopenAsync(poll.DeckId, poll.Slide);

        closed.TryGetProperty("clock", out _).ShouldBeFalse();
        var clock = reopened.Clock.ShouldNotBeNull();
        (clock.ClosesAt, clock.LimitMs).ShouldBe((At(TimeSpan.FromSeconds(LIMIT)), LIMIT_MS));
    }

    [Test]
    public async Task NewRound_WhenManual_ShouldHaveNoClockUntilItOpens()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Limit = LIMIT, Opens = PollOpens.Manual });
        await ActAsync(poll, "open");
        await ActAsync(poll, "close");

        var draft = await ActAsync(poll, "round");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var opened = await ActAsync(poll, "open");

        draft.TryGetProperty("clock", out _).ShouldBeFalse();
        ClockOf(opened).ShouldBe((At(TimeSpan.FromSeconds(LIMIT)), LIMIT_MS));
    }

    [Test]
    public async Task NewRound_WhenItOpensOnArrival_ShouldStartItsClock()
    {
        var poll = await SeedWithLimitAsync();
        await ActAsync(poll, "open");
        await ActAsync(poll, "close");
        Clock.Advance(TimeSpan.FromMinutes(1));

        var next = await ActAsync(poll, "round");

        ClockOf(next).ShouldBe((At(TimeSpan.FromSeconds(LIMIT)), LIMIT_MS));
    }

    [Test]
    public async Task Open_WhenThePollHasNoLimit_ShouldHaveNoClockAndStayOpen()
    {
        var poll = await SeedPollAsync();
        var opened = await ActAsync(poll, "open");
        var round = opened.GetProperty("round").GetString()!;
        await using var guest = await JoinAsync(poll);

        await AdvanceAsync(TimeSpan.FromHours(1));
        using var answered = await guest.AnswerAsync(poll.Code, new AnswerRequest(round, [1], 0));

        opened.TryGetProperty("clock", out _).ShouldBeFalse();
        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RoundAsync(round)).ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task AddTime_JustBeforeTheDeadline_ShouldMoveItByTenSeconds()
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        var openedAt = Clock.GetUtcNow();
        Clock.Advance(TimeSpan.FromSeconds(LIMIT));

        var added = await ActAsync(poll, "time", new { seconds = 10 });
        await AdvanceAsync(TimeSpan.FromSeconds(2));
        var pastTheFirstDeadline = await RoundAsync(round);
        await AdvanceAsync(TimeSpan.FromSeconds(10));

        ClockOf(added).ShouldBe((openedAt.AddSeconds(LIMIT + 10).ToUnixTimeMilliseconds(), LIMIT_MS + 10_000));
        pastTheFirstDeadline.ClosedAt.ShouldBeNull();
        (await RoundAsync(round)).ClosedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task AddTime_WhenTimeIsUp_ShouldBeRefused()
    {
        var poll = await SeedWithLimitAsync();
        var round = await OpenAsync(poll);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT) + MILLISECOND);

        var refused = await RefusedAsync(poll, new { seconds = 10 });

        refused.ShouldBe((HttpStatusCode.Conflict, PollRefusals.WRONG_PHASE));
        (await RoundAsync(round)).LimitMs.ShouldBe(LIMIT_MS);
    }

    [TestCase("draft")]
    [TestCase("noLimit")]
    public async Task AddTime_WhenThereIsNoRunningClock_ShouldBeRefused(string state)
    {
        var poll = await SeedPollAsync();
        if (state == "noLimit")
        {
            await ActAsync(poll, "open");
        }

        var refused = await RefusedAsync(poll, new { seconds = 10 });

        refused.ShouldBe((HttpStatusCode.Conflict, PollRefusals.WRONG_PHASE));
    }

    [TestCase("""{"seconds":20}""")]
    [TestCase("{}")]
    public async Task AddTime_WhenNotTenSeconds_ShouldReturn400(string body)
    {
        var poll = await SeedWithLimitAsync();
        await ActAsync(poll, "open");

        var refused = await RefusedAsync(poll, JsonSerializer.Deserialize<JsonElement>(body));

        refused.ShouldBe((HttpStatusCode.BadRequest, "seconds: must be 10"));
    }

    private async Task<SeededPoll> SeedWithLimitAsync()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Limit = LIMIT });
        return poll;
    }

    private async Task<GuestClient> JoinAsync(SeededPoll poll)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", poll.Code);
        return guest;
    }

    private async Task<JsonElement> ActAsync(SeededPoll poll, string action, object? body = null)
    {
        using var response = await PostAsync(poll, action, body);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<string> OpenAsync(SeededPoll poll) => (await ActAsync(poll, "open")).GetProperty("round").GetString()!;

    private Task<HttpResponseMessage> PostAsync(SeededPoll poll, string action, object? body)
        => Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/{action}", body == null ? null : JsonContent.Create(body));

    private async Task<(HttpStatusCode, string?)> RefusedAsync(SeededPoll poll, object body)
    {
        using var response = await PostAsync(poll, "time", body);
        var error = await response.Content.ReadFromJsonAsync<JsonElement>();
        return (response.StatusCode, error.GetProperty("error").GetString());
    }

    private async Task AdvanceAsync(TimeSpan by)
    {
        Clock.Advance(by);
        await _probe.TurnAsync(Clock.GetUtcNow());
    }

    private long At(TimeSpan fromNow) => (Clock.GetUtcNow() + fromNow).ToUnixTimeMilliseconds();

    private static (long ClosesAt, int LimitMs) ClockOf(JsonElement view)
    {
        var clock = view.GetProperty("clock");
        return (clock.GetProperty("closesAt").GetInt64(), clock.GetProperty("limitMs").GetInt32());
    }

    private async Task<PollRound> RoundAsync(string roundId)
    {
        var id = Guid.Parse(roundId);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking().SingleAsync(r => r.Id == id);
    }

    private async Task<int> AnswersAsync(string roundId)
    {
        var id = Guid.Parse(roundId);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollAnswers.CountAsync(a => a.RoundId == id);
    }

    // The app's writer, with a step a test runs after the request is in and before its answer is queued.
    private sealed class LateCommitWriter(IRoundAnswerWriter inner, Action beforeCommit) : IRoundAnswerWriter
    {
        public Task<RoundWrite> ReplaceAsync(PollRoundRef round, string guestId, IReadOnlyList<int> picks, int expectedRevision, string? text = null, DateTimeOffset? arrived = null)
        {
            beforeCommit();
            return inner.ReplaceAsync(round, guestId, picks, expectedRevision, text, arrived);
        }
    }
}
