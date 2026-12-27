using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Render.Print;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// SW-11's rows (C5): the indexes and checks the quiz stands on, and that a slide that was a quiz is still a sound poll.
[TestFixture]
public class QuizDataTests : PollTestFixture
{
    private const string POLL_SLOTS = """{"question":"Which practice helped most?","options":["Pairing","Small batches"]}""";

    private QuizRowSeed Quiz => new(Factory.Services);

    // Go live must not open the deck's Q&A round, so the unclosed rounds are the ones a test seeds.
    protected override void ConfigurePollServices(IServiceCollection services) => FakeQaRounds.AddTo(services);

    [Test]
    public async Task Round_WhenAPollRoundIsOpenToo_ShouldBeAllowed()
    {
        var seeded = await SeedPollAsync();
        var poll = await Rows.RoundAsync(seeded.SlideId, seeded.SessionId);
        await Quiz.QuizAsync(seeded.SlideId);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);

        var question = await Quiz.OpenAsync(run, 1);

        question.Kind.ShouldBe(PollKind.Quiz);
        question.Number.ShouldBe(poll.Number);
        (await OpenKindsAsync(seeded.SessionId)).ShouldBe([PollKind.Slide, PollKind.Quiz], ignoreOrder: true);
    }

    [Test]
    public async Task Round_WhenTwoAreUnclosed_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        await Quiz.OpenAsync(run, 1);

        var second = await Should.ThrowAsync<DbUpdateException>(() => Quiz.ScheduledAsync(run, 2, DateTimeOffset.UnixEpoch));

        second.InnerException.ShouldBeRefusedBy("UNIQUE constraint failed: PollRounds.SessionId, PollRounds.Kind", DbRefusal.Unique("IX_PollRounds_SessionId_Kind_Open"));
    }

    [Test]
    public async Task Round_WhenTheSlideBecomesAPollAgain_ShouldLeaveTheQuizRoundsOut()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var question = await Quiz.OpenAsync(run, 1);
        await Rows.LayoutAsync(seeded.SlideId, "poll", POLL_SLOTS);

        var response = await Client.PostAsync($"/api/decks/{seeded.DeckId}/polls/{seeded.Slide}/open", null);

        response.EnsureSuccessStatusCode();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var rounds = await db.PollRounds.AsNoTracking().Where(r => r.SlideId == seeded.SlideId).ToListAsync();
        rounds.Count.ShouldBe(2);
        rounds.Single(r => r.Kind == PollKind.Slide).Number.ShouldBe(1);
        rounds.Single(r => r.Id == question.Id).ClosedAt.ShouldBeNull();
    }

    // The poll's arrival, results and print each read the slide's rounds, and a quiz round is none of them.
    [Test]
    public async Task Arrival_WhenTheSlideWasAQuiz_ShouldOpenAFirstPollRound()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var question = await Quiz.OpenAsync(run, 1);
        await Quiz.CloseAsync(question.Id);
        await Rows.LayoutAsync(seeded.SlideId, "poll", POLL_SLOTS);
        await MoveAsync(seeded.DeckId, seeded.OtherSlide);

        await MoveAsync(seeded.DeckId, seeded.Slide);

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var results = await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = seeded.DeckId, slide = seeded.Slide });
        var listed = results.GetProperty("sessions").EnumerateArray().Single().GetProperty("rounds").EnumerateArray().ToList();
        listed.ShouldHaveSingleItem().GetProperty("number").GetInt32().ShouldBe(1);
        (await OpenKindsAsync(seeded.SessionId)).ShouldBe([PollKind.Slide]);
    }

    // Round 1 is the poll's and the quiz's rounds number up to 2, so a print that took every kind would pick a quiz round.
    [Test]
    public async Task Print_WhenLaterQuizRoundsHaveHigherNumbers_ShouldPrintThePollsResult()
    {
        var seeded = await SeedPollAsync();
        var poll = await Rows.RoundAsync(seeded.SlideId, seeded.SessionId);
        await Rows.AnswerAsync(poll.Id, "guest-1", 1);
        await Rows.CloseAsync(poll.Id, joinedAtClose: 1);
        await Quiz.QuizAsync(seeded.SlideId);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        await Quiz.CloseAsync((await Quiz.OpenAsync(run, 1)).Id);
        var last = await Quiz.CloseAsync((await Quiz.OpenAsync(run, 2)).Id);
        await Rows.LayoutAsync(seeded.SlideId, "poll", JsonSerializer.Serialize(new { question = PollSeed.QUESTION, options = PollSeed.OPTIONS }));

        var printed = await PrintAsync(seeded);

        last.Number.ShouldBeGreaterThan(poll.Number);
        printed.ShouldHaveSingleItem().Slide.ShouldBe(seeded.Slide);
    }

    [Test]
    public async Task Round_WhenItsRunDoesNotExist_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        run.Id = Guid.NewGuid();

        var refused = await Should.ThrowAsync<DbUpdateException>(() => Quiz.OpenAsync(run, 1));

        refused.InnerException.ShouldBeRefusedBy(
            "FOREIGN KEY constraint failed", "violates foreign key constraint \"FK_PollRounds_QuizRuns_QuizRunId\"");
    }

    [Test]
    public async Task Player_WhenTheNameIsTaken_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        await Quiz.PlayerAsync(seeded.SessionId, "guest-1", "Ploy");

        var name = await Should.ThrowAsync<DbUpdateException>(() => Quiz.PlayerAsync(seeded.SessionId, "guest-2", "ploy"));
        var guest = await Should.ThrowAsync<DbUpdateException>(() => Quiz.PlayerAsync(seeded.SessionId, "guest-1", "Noor"));

        name.InnerException.ShouldBeRefusedBy("UNIQUE constraint failed: QuizPlayers.SessionId, QuizPlayers.NameKey", DbRefusal.Unique("IX_QuizPlayers_SessionId_NameKey"));
        guest.InnerException.ShouldBeRefusedBy("UNIQUE constraint failed: QuizPlayers.SessionId, QuizPlayers.GuestId", DbRefusal.Unique("IX_QuizPlayers_SessionId_GuestId"));
    }

    [Test]
    public async Task Player_WhenTwoMakeOneNameAtOnce_ShouldKeepOne()
    {
        var seeded = await SeedPollAsync();

        var both = new[] { "guest-1", "guest-2" }.Select(guest => Task.Run(() => Quiz.PlayerAsync(seeded.SessionId, guest, "Aiko"))).ToList();
        await Should.ThrowAsync<DbUpdateException>(() => Task.WhenAll(both));

        both.Count(t => t.IsCompletedSuccessfully).ShouldBe(1);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.QuizPlayers.AsNoTracking().CountAsync(p => p.SessionId == seeded.SessionId)).ShouldBe(1);
    }

    // NFKC writes some characters out as many, so a name within its limit can have a key far past it.
    [Test]
    public async Task Player_WhenTheKeyIsLongerThanANameMayBe_ShouldBeStored()
    {
        var seeded = await SeedPollAsync();
        var name = string.Concat(Enumerable.Repeat("\uFDFA", 5));
        var checkedName = QuizNames.Check(name).ShouldBeOfType<QuizNameCheck.Accepted>();

        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest-1", name);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await db.QuizPlayers.SingleAsync(p => p.Id == player.Id);
        stored.RefusedKeys = [stored.NameKey];
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var read = await db.QuizPlayers.AsNoTracking().SingleAsync(p => p.Id == player.Id);
        read.NameKey.Length.ShouldBeGreaterThan(QuizNames.MAX_LENGTH);
        read.NameKey.ShouldBe(checkedName.Key);
        read.RefusedKeys.ShouldBe([checkedName.Key]);
    }

    [Test]
    public async Task Run_WhenItsNumberIsTaken_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);

        var second = await Should.ThrowAsync<DbUpdateException>(() => Quiz.RunAsync(seeded.SlideId, seeded.SessionId));

        second.InnerException.ShouldBeRefusedBy(
            "UNIQUE constraint failed: QuizRuns.SlideId, QuizRuns.SessionId, QuizRuns.Number", DbRefusal.Unique("IX_QuizRuns_SlideId_SessionId_Number"));
    }

    [Test]
    public async Task Settings_WhenStored_ShouldReadBack()
    {
        var seeded = await SeedPollAsync();
        var stored = new QuizSettings(QuizScoringMode.Accuracy, 60, PollOpens.Manual, [3, 1, 2]);
        await Quiz.QuizAsync(seeded.SlideId, stored);
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId, scoring: QuizScoringMode.Accuracy);
        await Quiz.PlayerAsync(seeded.SessionId, "guest-1", "Marcus", fromQuestion: 2);
        var round = await Quiz.OpenAsync(run, 1);
        await Quiz.AnswerAsync(round.Id, "guest-1", pick: 2, elapsedMs: 1200);
        await Quiz.CloseAsync(round.Id, shown: true);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var poll = await db.Polls.AsNoTracking().SingleAsync(p => p.SlideId == seeded.SlideId);
        var read = QuizSettings.Read(poll.Quiz!)!;
        var closed = await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round.Id);

        poll.Kind.ShouldBe(PollKind.Slide);
        (read.Scoring, read.Limit, read.Opens).ShouldBe((QuizScoringMode.Accuracy, 60, PollOpens.Manual));
        read.Correct.ShouldBe([3, 1, 2]);
        (closed.QuizRunId, closed.Question, closed.Correct, closed.LimitMs).ShouldBe((run.Id, 1, 3, 60000));
        closed.Final!.Question.ShouldBe("Who is paged first?");
        closed.Final.Counts.ShouldBe([0, 0, 1]);
        (await db.PollAnswers.AsNoTracking().SingleAsync(a => a.RoundId == round.Id)).ElapsedMs.ShouldBe(1200);
        (await db.QuizRuns.AsNoTracking().SingleAsync(r => r.Id == run.Id)).Scoring.ShouldBe(QuizScoringMode.Accuracy);
        var player = await db.QuizPlayers.AsNoTracking().SingleAsync(p => p.SessionId == seeded.SessionId);
        (player.Name, player.Assigned, player.FromQuestion).ShouldBe(("Marcus", true, 2));
        player.RefusedKeys.ShouldBeEmpty();
    }

    private async Task<IReadOnlyList<PrintPoll>> PrintAsync(SeededPoll seeded)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPrintPollResults>().ReadAsync(seeded.DeckId, seeded.SessionId, CancellationToken.None);
    }

    private async Task<List<PollKind>> OpenKindsAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollRounds.AsNoTracking().Where(r => r.SessionId == sessionId && r.ClosedAt == null).Select(r => r.Kind).ToListAsync();
    }
}
