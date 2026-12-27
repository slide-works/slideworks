using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// Who picked what (C14): who may read it, and that its numbers are the ones the room saw.
[TestFixture]
public class QuizResultsTests : QuizResultsFixture
{
    private const string FIRST = "Who is paged first?";
    private const string SECOND = "A page can wait until morning.";
    private const string THIRD = "What comes after the fix?";

    [Test]
    public async Task Get_ShouldSayWhoPickedWhatAsQuizJsonDoes()
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);

        var list = await ReadAsync(ResultsUrl(seeded.DeckId));
        var results = await RunResultsAsync(seeded, run);

        JsonShape.AssertMatches(
            JsonSerializer.SerializeToElement(new { list, run = results }), "quiz-results.json", ScreenShapes.QuizResults);
        var entry = list.GetProperty("sessions").EnumerateArray().Single();
        entry.GetProperty("run").GetString().ShouldBe(run.Id.ToString());
        entry.GetProperty("title").GetString().ShouldBe("On-call basics: what did you learn?");
        entry.GetProperty("playedOn").GetString().ShouldBe(results.GetProperty("playedOn").GetString());
        Asked(results).ShouldBe([FIRST, SECOND, THIRD]);
        // Speed with a 20 s limit: 850 for 3 s, 900 for 2 s, 800 for 4 s.
        People(results).ShouldBe([("Ploy", 1, 2550, 9000), ("Noor", 2, 1700, 26000), ("Aiko", 3, 0, 43000)]);
        AnswersOf(results, "Noor").ShouldBe(["0/right/3000", "-", "0/right/3000"]);
        AnswersOf(results, "Aiko").ShouldBe(["2/wrong/3000", "-", "-"]);
        var second = results.GetProperty("questions")[1];
        second.GetProperty("options").EnumerateArray().Select(o => o.GetString()).ShouldBe(["True", "False"]);
        second.GetProperty("correct").GetInt32().ShouldBe(2);
        second.GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([0, 1]);
    }

    [TestCase("")]
    [TestCase("/{run}")]
    public async Task Get_WhenTheCallerCanOnlyView_ShouldBeForbidden(string route)
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);
        await SharingApi.PutOkAsync(Client, seeded.DeckId, "link");
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.GetAsync(Url(seeded, run, route));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldContain("Only a person who can present the deck can read its quiz results");
        body.ShouldNotContain("Ploy");
        body.ShouldNotContain("paged");
    }

    [TestCase("")]
    [TestCase("/{run}")]
    public async Task Get_WhenTheCallerCanEdit_ShouldBeAllowed(string route)
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);
        await using (var sam = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            var (isError, _) = await sam.CallToolAsync("set_sharing", new { deck = seeded.DeckId, level = "named", person = TestUser.Alex.Email, access = "write" });
            isError.ShouldBeFalse();
        }
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.GetAsync(Url(seeded, run, route));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [TestCase("")]
    [TestCase("/{run}")]
    public async Task Get_WhenTheCallerCannotView_ShouldBeNotFound(string route)
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);
        using var alex = ClientFor(TestUser.Alex);
        using var admin = ClientFor(TestUser.Ada);

        var stranger = await alex.GetAsync(Url(seeded, run, route));
        var administrator = await admin.GetAsync(Url(seeded, run, route));

        stranger.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        administrator.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase("")]
    [TestCase("/{run}")]
    public async Task Get_WhenNotSignedInOrNotApproved_ShouldBeRefused(string route)
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);
        await SharingApi.PutOkAsync(Client, seeded.DeckId, "link");
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var pending = ClientFor(TestUser.NewPending());

        var signedOut = await anonymous.GetAsync(Url(seeded, run, route));
        var waiting = await pending.GetAsync(Url(seeded, run, route));

        signedOut.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        waiting.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [TestCase("/{run}")]
    public async Task Get_WhenTheRunIsAnotherDecks_ShouldBeNotFound(string route)
    {
        var theirs = await SeedQuizAsync();
        var run = await PlayedThreeAsync(theirs);
        var mine = await SharingApi.CreateDeckAsync(Client);

        var response = await Client.GetAsync(Url(theirs with { DeckId = mine }, run, route));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_AfterTheSlideWasEdited_ShouldShowWhatWasAsked()
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);
        var before = await RunResultsAsync(seeded, run);

        await ChangeAsync(async db =>
        {
            var slide = await db.Slides.SingleAsync(s => s.Id == seeded.SlideId);
            slide.SlotsJson = """{"title":"Renamed","questions":[{"question":"Another?","options":["Yes","No"]}]}""";
            slide.DeletedAt = Clock.GetUtcNow();
        });
        var after = await RunResultsAsync(seeded, run);

        after.GetProperty("questions").GetRawText().ShouldBe(before.GetProperty("questions").GetRawText());
        after.GetProperty("people").GetRawText().ShouldBe(before.GetProperty("people").GetRawText());
        Asked(after).ShouldBe([FIRST, SECOND, THIRD]);
        after.GetProperty("title").GetString().ShouldBe("Renamed");
    }

    [Test]
    public async Task Get_WhenTheCorrectAnswerWasChanged_ShouldCountAgain()
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);

        // What an edit of quiz.correct writes on the run's counting rounds (C6, D15): the third option of question 1.
        await ChangeAsync(async db => (await db.PollRounds.SingleAsync(r => r.QuizRunId == run.Id && r.Question == 1)).Correct = 3);
        var results = await RunResultsAsync(seeded, run);

        People(results).ShouldBe([("Ploy", 1, 1700, 9000), ("Noor", 2, 850, 26000), ("Aiko", 2, 850, 43000)]);
        AnswersOf(results, "Aiko")[0].ShouldBe("2/right/3000");
        results.GetProperty("questions")[0].GetProperty("correct").GetInt32().ShouldBe(3);
    }

    [Test]
    public async Task Get_WhenAQuestionWasReplayed_ShouldShowTheLastAnswers()
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);

        await PlayAsync(run, 1, ("guest-aiko", 0, 2000));
        var results = await RunResultsAsync(seeded, run);

        Asked(results).ShouldBe([FIRST, SECOND, THIRD]);
        AnswersOf(results, "Aiko").ShouldBe(["0/right/2000", "-", "-"]);
        AnswersOf(results, "Ploy")[0].ShouldBe("-");
        People(results).ShouldBe([("Ploy", 1, 1700, 26000), ("Aiko", 2, 900, 42000), ("Noor", 3, 850, 43000)]);
        results.GetProperty("questions")[0].GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([1, 0, 0]);
    }

    [Test]
    public async Task Get_WhenAReplayIsWaitingOrOpen_ShouldCountWhatTheRoomsBoardCounts()
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedThreeAsync(seeded);
        var waiting = await Quiz.ScheduledAsync(run, 3, Clock.GetUtcNow().AddSeconds(3));

        var whileWaiting = await RunResultsAsync(seeded, run);
        await ChangeAsync(async db => (await db.PollRounds.SingleAsync(r => r.Id == waiting.Id)).OpenedAt = Clock.GetUtcNow());
        var whileOpen = await RunResultsAsync(seeded, run);

        Asked(whileWaiting).ShouldBe([FIRST, SECOND, THIRD]);
        Asked(whileOpen).ShouldBe([FIRST, SECOND]);
        People(whileOpen).ShouldBe([("Ploy", 1, 1750, 5000), ("Noor", 2, 850, 23000), ("Aiko", 3, 0, 23000)]);
    }

    [Test]
    public async Task Get_WhenTheSessionStillRuns_ShouldStopAtTheLastClosedQuestion()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-ploy", "Ploy");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-ploy", 0, 3000));
        var open = await Quiz.OpenAsync(run, 2);
        await Quiz.AnswerAsync(open.Id, "guest-ploy", 1, 1000);

        var results = await RunResultsAsync(seeded, run);

        Asked(results).ShouldBe([FIRST]);
        People(results).ShouldBe([("Ploy", 1, 850, 3000)]);
    }

    [Test]
    public async Task Get_WhenAQuestionWasNeverAsked_ShouldKeepTheOthersNumbers()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-ploy", "Ploy");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-ploy", 0, 3000));
        await PlayAsync(run, 3, ("guest-ploy", 0, 4000));

        var results = await RunResultsAsync(seeded, run);

        results.GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("number").GetInt32()).ShouldBe([1, 3]);
        Asked(results).ShouldBe([FIRST, THIRD]);
    }

    [Test]
    public async Task Get_WhenAnotherQuizSlideWasOnlyVisited_ShouldListWhoCameAfter()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-ploy", "Ploy");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-ploy", 0, 2000));
        Clock.Advance(TimeSpan.FromMinutes(1));
        var other = await OtherQuizAsync(seeded);
        await Quiz.RunAsync(other, seeded.SessionId);
        await PlayerAsync(seeded, "guest-noor", "Noor");

        var results = await RunResultsAsync(seeded, run);

        People(results).ShouldBe([("Ploy", 1, 900, 2000), ("Noor", 2, 0, 20000)]);
    }

    [Test]
    public async Task Get_WhenNoQuestionHasClosed_ShouldListNothing()
    {
        var seeded = await SeedQuizAsync();
        var run = await RunAsync(seeded);
        await Quiz.OpenAsync(run, 1);

        var list = await ReadAsync(ResultsUrl(seeded.DeckId));
        var response = await Client.GetAsync(Url(seeded, run, "/{run}"));

        list.GetProperty("sessions").GetArrayLength().ShouldBe(0);
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenNobodyPlayed_ShouldHaveNoPeople()
    {
        var seeded = await SeedQuizAsync();
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1);

        var results = await RunResultsAsync(seeded, run);

        Asked(results).ShouldBe([FIRST]);
        results.GetProperty("people").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Get_InAccuracy_ShouldSplitByTimeAndShareOnlyALevelTime()
    {
        var seeded = await SeedQuizAsync();
        foreach (var name in new[] { "Ploy", "Noor", "Aiko" })
        {
            await PlayerAsync(seeded, $"guest-{name}", name);
        }
        var run = await RunAsync(seeded, scoring: QuizScoringMode.Accuracy);
        await PlayAsync(run, 1, ("guest-Ploy", 0, 5000), ("guest-Noor", 0, 4000), ("guest-Aiko", 0, 4000));

        var results = await RunResultsAsync(seeded, run);

        // Who came first stands first among those who share a place.
        People(results).ShouldBe([("Noor", 1, 1000, 4000), ("Aiko", 1, 1000, 4000), ("Ploy", 3, 1000, 5000)]);
    }

    [Test]
    public async Task Get_InAccuracyWhenNobodyHasAPoint_ShouldShareFirstAndKeepTheTimeOrder()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", "Ploy");
        await PlayerAsync(seeded, "guest-b", "Noor");
        var run = await RunAsync(seeded, scoring: QuizScoringMode.Accuracy);
        await PlayAsync(run, 1, ("guest-a", 1, 5000), ("guest-b", 1, 4000));

        var results = await RunResultsAsync(seeded, run);

        People(results).ShouldBe([("Noor", 1, 0, 4000), ("Ploy", 1, 0, 5000)]);
    }

    [Test]
    public async Task Get_WhenTheQuizWasPlayedAgain_ShouldKeepEachRunsOwnPeople()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-ploy", "Ploy");
        var first = await RunAsync(seeded);
        await PlayAsync(first, 1, ("guest-ploy", 0, 2000));
        var second = await RunAsync(seeded, number: 2);
        await PlayerAsync(seeded, "guest-noor", "Noor");
        await PlayAsync(second, 1, ("guest-noor", 0, 4000));

        var list = await ReadAsync(ResultsUrl(seeded.DeckId));
        var earlier = await RunResultsAsync(seeded, first);
        var later = await RunResultsAsync(seeded, second);

        list.GetProperty("sessions").EnumerateArray().Select(s => s.GetProperty("run").GetString())
            .ShouldBe([second.Id.ToString(), first.Id.ToString()]);
        People(earlier).ShouldBe([("Ploy", 1, 900, 2000)]);
        People(later).ShouldBe([("Noor", 1, 800, 4000), ("Ploy", 2, 0, 20000)]);
    }

    [Test]
    public async Task Get_ShouldNotHoldGuestIds()
    {
        const string GUEST = "guest-9f3c2b7a5d1e4c08";
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, GUEST, "Ploy");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, (GUEST, 0, 2000));

        var bodies = new List<string>();
        foreach (var route in new[] { "", "/{run}" })
        {
            bodies.Add(await Client.GetStringAsync(Url(seeded, run, route)));
        }

        bodies.Count.ShouldBe(2);
        bodies.Skip(1).ShouldAllBe(body => body.Contains("Ploy", StringComparison.Ordinal));
        bodies.ShouldAllBe(body => !body.Contains(GUEST, StringComparison.Ordinal));
    }

    // A second quiz slide in the seeded deck.
    private async Task<Guid> OtherQuizAsync(SeededPoll seeded)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, seeded.DeckId, "A second round");
        var slideId = Guid.Empty;
        await ChangeAsync(async db => slideId = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == seeded.DeckId && s.DeletedAt == null)
            .OrderByDescending(s => s.Position)
            .Select(s => s.Id)
            .FirstAsync());
        await Quiz.QuizAsync(slideId);
        return slideId;
    }

    private static string Url(SeededPoll seeded, QuizRun run, string route)
        => ResultsUrl(seeded.DeckId) + route.Replace("{run}", run.Id.ToString(), StringComparison.Ordinal);

    // Ploy gets all three right, Noor the first and third, Aiko none: they came in that order.
    private async Task<QuizRun> PlayedThreeAsync(SeededPoll seeded)
    {
        await PlayerAsync(seeded, "guest-ploy", "Ploy");
        await PlayerAsync(seeded, "guest-noor", "Noor");
        await PlayerAsync(seeded, "guest-aiko", "Aiko");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-ploy", 0, 3000), ("guest-noor", 0, 3000), ("guest-aiko", 2, 3000));
        await PlayAsync(run, 2, ("guest-ploy", 1, 2000));
        await PlayAsync(run, 3, ("guest-ploy", 0, 4000), ("guest-noor", 0, 3000));
        return run;
    }
}
