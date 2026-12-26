using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Features.Qa.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Qa;

// DELETE /api/join/{code}/questions/{number} on the real IQuestionWithdrawal (Q5, D7, D26): who may withdraw what and when, the
// refusal bodies, that the question leaves every view and its upvotes are dropped, and the races with the presenter's Show
// and with closing the round. The asker and the other guests are real guests who joined the seeded session; questions and
// earlier upvotes come from QaRowSeed. The app is shared by the fixture, so every test seeds a deck of its own.
[TestFixture]
[CancelAfter(60000)]
public class QuestionWithdrawalTests : QaTestFixture
{
    private const string FIRST = "How do you split a big change?";

    private const string SECOND = "What is the smallest slice you have shipped?";

    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _second = new();
    private readonly WriteHold _questionUpdate = new(WriteHold.Writes("UPDATE", "Questions"));
    private readonly WriteHold _roundClose = new(WriteHold.Writes("UPDATE", "PollRounds"));

    private FakeQuestionPublisher Publisher => Factory.Services.GetRequiredService<FakeQuestionPublisher>();

    // Static because the app's container may build the writer from another root than the fixture's: one shared hook it reaches.
    private static readonly VoterMovesOn _voters = new();

    private static VoterMovesOn Voters => _voters;

    private QaRevisions Revisions => Factory.Services.GetRequiredService<QaRevisions>();

    protected override void ConfigureQaServices(IServiceCollection services)
    {
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second, _questionUpdate, _roundClose));
        FakeQuestionPublisher.AddTo(services);
        services.AddSingleton<IRoundAnswerWriter>(provider => new VoterMovesOnWriter(_voters, provider.GetRequiredService<AnswerWriter>()));
    }

    [Test]
    public async Task Withdraw_WhenOwnOpenQuestion_ShouldAnswer204AndLeaveEveryGuestView()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await using var other = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await QaRowSeed.QuestionAsync(qa.RoundId, SECOND, guestId: other.GuestId);
        var publishes = Publisher.PublishesOf(qa.DeckId);

        var response = await asker.WithdrawQuestionAsync(qa.Code, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await response.Content.ReadAsStringAsync()).ShouldBeEmpty();
        Texts(await BodyAsync(await asker.GetQuestionsAsync(qa.Code))).ShouldBe([SECOND]);
        Texts(await BodyAsync(await other.GetQuestionsAsync(qa.Code))).ShouldBe([SECOND]);
        Texts(await BodyAsync(await other.GetQuestionsAsync(qa.Code, "th"))).ShouldBe([SECOND]);
        (await PresenterViewAsync(qa)).GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("text").GetString()).ShouldBe([SECOND]);
        Publisher.PublishesOf(qa.DeckId).ShouldBe(publishes + 1);
        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Withdraw_WhenOwnWaitingQuestion_ShouldLeaveThePresentersToReview()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, QuestionState.Waiting, guestId: asker.GuestId);

        var response = await asker.WithdrawQuestionAsync(qa.Code, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var view = await PresenterViewAsync(qa);
        view.GetProperty("questions").GetArrayLength().ShouldBe(0);
        view.GetProperty("counts").GetProperty("waiting").GetInt32().ShouldBe(0);
    }

    [Test]
    public async Task Withdraw_WhenOwnHiddenQuestion_ShouldBeAllowed()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, hidden: true, guestId: asker.GuestId);

        var response = await asker.WithdrawQuestionAsync(qa.Code, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Withdraw_WhenAnotherGuestsQuestion_ShouldBe404NoQuestion()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await using var other = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);

        await ShouldRefuseAsync(await other.WithdrawQuestionAsync(qa.Code, 1), HttpStatusCode.NotFound, GuestQaErrors.NO_QUESTION);

        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenNoSuchNumber_ShouldBe404NoQuestion()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);

        await ShouldRefuseAsync(await asker.WithdrawQuestionAsync(qa.Code, 7), HttpStatusCode.NotFound, GuestQaErrors.NO_QUESTION);

        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenAlreadyWithdrawn_ShouldBe404NoQuestion()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        (await asker.WithdrawQuestionAsync(qa.Code, 1)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var revision = await Revisions.CurrentAsync(qa.RoundId.ToString());

        await ShouldRefuseAsync(await asker.WithdrawQuestionAsync(qa.Code, 1), HttpStatusCode.NotFound, GuestQaErrors.NO_QUESTION);

        (await Revisions.CurrentAsync(qa.RoundId.ToString())).ShouldBe(revision);
    }

    [Test]
    public async Task Withdraw_WhenAnswered_ShouldBe409Answered()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, QuestionState.Answered, guestId: asker.GuestId);

        await ShouldRefuseAsync(await asker.WithdrawQuestionAsync(qa.Code, 1), HttpStatusCode.Conflict, GuestQaErrors.ANSWERED);

        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenOnScreen_ShouldBe409OnScreen()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, onScreen: true, guestId: asker.GuestId);

        await ShouldRefuseAsync(await asker.WithdrawQuestionAsync(qa.Code, 1), HttpStatusCode.Conflict, GuestQaErrors.ON_SCREEN);

        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenNotOnTheRoster_ShouldBe404NoSession()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await using var stranger = await GuestClient.ConnectAsync(Factory);

        var response = await stranger.WithdrawQuestionAsync(qa.Code, 1);
        var body = await BodyAsync(response);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        body.GetProperty("error").GetString().ShouldBe("no_session");
        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenQuestionsOff_ShouldBe404NoQuestion()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await QaRowSeed.SettingsAsync(qa.DeckId, QaSettings.Default with { Questions = QaQuestions.Off });

        await ShouldRefuseAsync(await asker.WithdrawQuestionAsync(qa.Code, 1), HttpStatusCode.NotFound, GuestQaErrors.NO_QUESTION);

        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenThreeGuestsUpvoted_ShouldDropEveryUpvoteAndBumpTheRevision()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await using var second = await JoinAsync(qa);
        await using var third = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await QaRowSeed.QuestionAsync(qa.RoundId, SECOND, guestId: second.GuestId);
        await QaRowSeed.VoteAsync(qa.RoundId, asker.GuestId, 1);
        await QaRowSeed.VoteAsync(qa.RoundId, second.GuestId, 1, 2);
        await QaRowSeed.VoteAsync(qa.RoundId, third.GuestId, 1);
        var revision = await Revisions.CurrentAsync(qa.RoundId.ToString());

        var response = await asker.WithdrawQuestionAsync(qa.Code, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await PicksAsync(qa, asker.GuestId)).ShouldBe([]);
        (await PicksAsync(qa, second.GuestId)).ShouldBe([1]);
        (await PicksAsync(qa, third.GuestId)).ShouldBe([]);
        (await Revisions.CurrentAsync(qa.RoundId.ToString())).ShouldBeGreaterThan(revision);
        var mine = (await BodyAsync(await second.GetQuestionsAsync(qa.Code))).GetProperty("mine");
        mine.GetProperty("picks").EnumerateArray().Select(p => p.GetInt32()).ShouldBe([2]);
    }

    [Test]
    public async Task Withdraw_WhenVoterChangedVoteMeanwhile_ShouldStillDropTheirPick()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await using var voter = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await QaRowSeed.QuestionAsync(qa.RoundId, SECOND, guestId: asker.GuestId);
        await QaRowSeed.VoteAsync(qa.RoundId, voter.GuestId, 1, 2);
        // The voter's answer moves on just before the first drop write, so that write is stale and must be tried again.
        Voters.Before(voter.GuestId, () => QaRowSeed.VoteAsync(qa.RoundId, voter.GuestId, 1, 2));

        var response = await asker.WithdrawQuestionAsync(qa.Code, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Voters.Interrupted.ShouldBeTrue("the first drop was not made stale");
        (await PicksAsync(qa, voter.GuestId)).ShouldBe([1]);
    }

    [Test]
    public async Task Withdraw_WhenVoteIsInFlightAndCommitsAfterTheSnapshot_ShouldDropThePickAndAnswerStale()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await using var voter = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await QaRowSeed.QuestionAsync(qa.RoundId, SECOND, guestId: asker.GuestId);
        HttpStatusCode? withdrawal = null;
        // The vote has validated its picks and is held just before its write; the whole withdrawal, snapshot included, runs now.
        Voters.Before(voter.GuestId, async () =>
        {
            using var response = await asker.WithdrawQuestionAsync(qa.Code, 1);
            withdrawal = response.StatusCode;
        });

        var response = await voter.VoteAsync(qa.Code, new VoteRequest(qa.RoundId.ToString(), [1, 2], 0));
        var body = await BodyAsync(response);

        Voters.Interrupted.ShouldBeTrue("the vote was not held before its write");
        withdrawal.ShouldBe(HttpStatusCode.NoContent);
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        body.GetProperty("error").GetString().ShouldBe(GuestQaErrors.STALE);
        (await PicksAsync(qa, voter.GuestId)).ShouldBe([1]);
        body.GetProperty("current").GetProperty("mine").GetProperty("picks").EnumerateArray().Select(p => p.GetInt32()).ShouldBe([2]);
    }

    [Test]
    public async Task Withdraw_WhenShowRacesWithdraw_ShouldEndOnScreenOr409NeverBoth()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        _locks.Watch($"qa-round:{qa.RoundId}");
        _second.Reset();
        // The show is held inside its transaction after putting the question on screen; the withdraw then starts. Under the
        // round's lock it reads the question on screen and is refused. Without the lock it would withdraw a question the
        // big screen shows.
        _questionUpdate.Arm(TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted);

        var show = Client.PostAsync($"/api/decks/{qa.DeckId}/qa/questions/1/show", null);
        await Bounded.AwaitAsync(_questionUpdate.Engaged, "the show's write", Gate.DefaultLimit);
        var withdraw = asker.WithdrawQuestionAsync(qa.Code, 1);
        await Bounded.AwaitAsync(Task.WhenAll(show, withdraw), "the show and the withdraw", Gate.DefaultLimit);
        _questionUpdate.Disarm();
        using var shown = await show;
        using var withdrawn = await withdraw;

        shown.StatusCode.ShouldBe(HttpStatusCode.OK);
        await ShouldRefuseAsync(withdrawn, HttpStatusCode.Conflict, GuestQaErrors.ON_SCREEN);
        var question = await StoredQuestionAsync(qa, 1);
        question.OnScreen.ShouldBeTrue();
        question.WithdrawnAt.ShouldBeNull();
    }

    [Test]
    public async Task Withdraw_WhenTranslationsStored_ShouldKeepThem()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        await QaRowSeed.TranslationAsync(qa.RoundId, 0, "th", "แบ่งการเปลี่ยนแปลงใหญ่อย่างไร");

        var response = await asker.WithdrawQuestionAsync(qa.Code, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await using var scope = Factory.Services.CreateAsyncScope();
        var kept = await scope.ServiceProvider.GetRequiredService<AppDbContext>().QuestionTranslations.AsNoTracking()
            .Where(t => t.RoundId == qa.RoundId).ToListAsync();
        kept.ShouldHaveSingleItem().Language.ShouldBe("th");
    }

    [Test]
    public async Task Withdraw_WhenRoundClosedWhileWaitingForTheLock_ShouldBe404NoQuestion()
    {
        var qa = await SeedQaAsync();
        await using var asker = await JoinAsync(qa);
        await QaRowSeed.QuestionAsync(qa.RoundId, FIRST, guestId: asker.GuestId);
        _locks.Watch($"qa-round:{qa.RoundId}");
        _second.Reset();
        // The close is held inside its transaction after writing ClosedAt; the withdraw then starts. It read the round as open
        // before the close committed, so only the check under the round's lock keeps it from changing a closed round.
        _roundClose.Arm(TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted);

        var close = CloseRoundAsync(qa);
        await Bounded.AwaitAsync(_roundClose.Engaged, "the close's write", Gate.DefaultLimit);
        var withdraw = asker.WithdrawQuestionAsync(qa.Code, 1);
        await Bounded.AwaitAsync(Task.WhenAll(close, withdraw), "the close and the withdraw", Gate.DefaultLimit);
        _roundClose.Disarm();
        using var response = await withdraw;

        await ShouldRefuseAsync(response, HttpStatusCode.NotFound, GuestQaErrors.NO_QUESTION);
        (await StoredQuestionAsync(qa, 1)).WithdrawnAt.ShouldBeNull();
    }

    private async Task CloseRoundAsync(SeededQa qa)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IQaRounds>().CloseAsync(qa.DeckId, qa.SessionId);
    }

    private async Task<GuestClient> JoinAsync(SeededQa qa)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", qa.Code);
        return guest;
    }

    private async Task<JsonElement> PresenterViewAsync(SeededQa qa)
    {
        var response = await Client.GetAsync($"/api/decks/{qa.DeckId}/qa");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await BodyAsync(response);
    }

    private async Task<Question> StoredQuestionAsync(SeededQa qa, int number)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Questions.AsNoTracking()
            .SingleAsync(q => q.RoundId == qa.RoundId && q.Position == number - 1);
    }

    private async Task<int[]> PicksAsync(SeededQa qa, string guestId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var answer = await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollAnswers.AsNoTracking()
            .SingleAsync(a => a.RoundId == qa.RoundId && a.GuestId == guestId);
        return [.. answer.Picks.Order()];
    }

    private static string?[] Texts(JsonElement view)
        => [.. view.GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("text").GetString())];

    private static async Task ShouldRefuseAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        var body = await BodyAsync(response);
        response.StatusCode.ShouldBe(status);
        JsonShape.AssertMatches(body, Example("question-withdraw.json").GetProperty("refusals")[0], "question-withdraw.json refusals", ScreenShapes.QuestionWithdraw);
        body.GetProperty("error").GetString().ShouldBe(code);
    }

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        if (text.Length == 0)
        {
            return default;
        }
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    private static JsonElement Example(string file)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));
        return document.RootElement.Clone();
    }

    // Runs a test's action once before a voter's first write reaches the real writer, as that voter changing their vote at the
    // same moment would.
    private sealed class VoterMovesOn
    {
        private readonly Lock _gate = new();
        private string? _guest;
        private Func<Task>? _action;

        public bool Interrupted { get; private set; }

        public void Before(string guestId, Func<Task> action)
        {
            lock (_gate)
            {
                _guest = guestId;
                _action = action;
            }
        }

        public async Task RunAsync(string guestId)
        {
            Func<Task>? action = null;
            lock (_gate)
            {
                if (_guest == guestId)
                {
                    action = _action;
                    _action = null;
                    Interrupted |= action is not null;
                }
            }
            if (action is not null)
            {
                await action();
            }
        }
    }

    private sealed class VoterMovesOnWriter(VoterMovesOn hook, IRoundAnswerWriter inner) : IRoundAnswerWriter
    {
        public async Task<RoundWrite> ReplaceAsync(PollRoundRef round, string guestId, IReadOnlyList<int> picks, int expectedRevision, string? text = null, DateTimeOffset? arrived = null)
        {
            await hook.RunAsync(guestId);
            return await inner.ReplaceAsync(round, guestId, picks, expectedRevision, text, arrived);
        }
    }
}
