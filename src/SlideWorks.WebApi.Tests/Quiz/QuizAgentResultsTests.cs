using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Render.Print;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// get_poll_results on a quiz slide (SW-11 C14): it goes into an agent's context, so it holds names, places, points, times
// and each question's totals, and nothing else.
[TestFixture]
[CancelAfter(60000)]
public class QuizAgentResultsTests : QuizResultsFixture
{
    private const string PLOY = "Ploy";
    private const string NOOR = "Noor";

    [Test]
    public async Task Get_ShouldNotSayWhoPickedWhat()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayerAsync(seeded, "guest-b", NOOR);
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-a", 0, 3000), ("guest-b", 2, 4000));
        await PlayAsync(run, 2, ("guest-a", 1, 2000));

        var result = await GetAsync(seeded);

        Keys(result).ShouldBe(["title", "resultsPage", "sessions"], ignoreOrder: true);
        result.GetProperty("title").GetString().ShouldBe("On-call basics: what did you learn?");
        result.GetProperty("resultsPage").GetString().ShouldEndWith($"/decks/{seeded.DeckId}/quiz-results");
        var session = Sessions(result).ShouldHaveSingleItem();
        Keys(session).ShouldBe(["startedAt", "open", "scoring", "players", "leaderboard", "questions"], ignoreOrder: true);
        session.GetProperty("players").GetInt32().ShouldBe(2);
        session.GetProperty("scoring").GetString().ShouldBe("speed");
        Board(session).ShouldBe([(1, PLOY, 1750, 5000), (2, NOOR, 0, 24000)]);
        foreach (var row in session.GetProperty("leaderboard").EnumerateArray())
        {
            Keys(row).ShouldBe(["place", "name", "points", "timeMs"], ignoreOrder: true);
        }
        var questions = session.GetProperty("questions").EnumerateArray().ToList();
        Numbers(session).ShouldBe([1, 2]);
        foreach (var question in questions)
        {
            Keys(question).ShouldBe(["number", "question", "options", "answered", "counts"], ignoreOrder: true);
        }
        questions[0].GetProperty("answered").GetInt32().ShouldBe(2);
        questions[0].GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([1, 0, 1]);
        questions[1].GetProperty("options").EnumerateArray().Select(o => o.GetString()).ShouldBe(["True", "False"]);
        result.GetRawText().ShouldNotContain("guest-a");
        result.GetRawText().ShouldNotContain("What comes after the fix?");
    }

    [Test]
    public async Task Get_WhenNobodyPlayed_ShouldHaveNoSessionAndNoQuestion()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        var run = await RunAsync(seeded);
        await Quiz.OpenAsync(run, 1);

        var result = await GetAsync(seeded);

        result.GetProperty("title").GetString().ShouldBe("On-call basics: what did you learn?");
        Sessions(result).ShouldBeEmpty();
        result.GetRawText().ShouldNotContain("The primary");
        result.GetRawText().ShouldNotContain(PLOY);
    }

    // Also when the quiz was started again and left: the run before it stands.
    [Test]
    public async Task Get_WhenPlayedTwiceInOneTalk_ShouldGiveTheLastRunWithAResult()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        await PlayAsync(await RunAsync(seeded, number: 2), 1, ("guest-a", 0, 2000));

        Board(Sessions(await GetAsync(seeded)).ShouldHaveSingleItem()).ShouldBe([(1, PLOY, 900, 2000)]);

        await RunAsync(seeded, number: 3);

        Board(Sessions(await GetAsync(seeded)).ShouldHaveSingleItem()).ShouldBe([(1, PLOY, 900, 2000)]);
    }

    [Test]
    public async Task Get_WhenOnlyTheThirdQuestionClosed_ShouldNumberItAsTheQuizDoes()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        var run = await RunAsync(seeded);
        await PlayAsync(run, 3, ("guest-a", 0, 3000));
        await Quiz.OpenAsync(run, 1);

        var session = Sessions(await GetAsync(seeded)).ShouldHaveSingleItem();

        Numbers(session).ShouldBe([3]);
        Board(session).ShouldBe([(1, PLOY, 850, 3000)]);
    }

    [Test]
    public async Task Get_WhenTwoTalksPlayedIt_ShouldGiveEachOldestFirst()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        (await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromMinutes(30));
        (await Client.PostAsync($"/api/decks/{seeded.DeckId}/live", null)).EnsureSuccessStatusCode();
        var next = seeded with { SessionId = await NewestSessionAsync(seeded.DeckId) };
        next.SessionId.ShouldNotBe(seeded.SessionId);
        await PlayerAsync(next, "guest-b", NOOR);
        // Going live on the quiz slide made the new talk's first run, with nothing played.
        await PlayAsync(await RunAsync(next, number: 2), 1, ("guest-b", 0, 3000));

        var sessions = Sessions(await GetAsync(seeded));

        sessions.Select(session => Board(session).Single().Name).ShouldBe([PLOY, NOOR]);
        sessions.Select(session => session.GetProperty("open").GetBoolean()).ShouldBe([false, true]);
    }

    [Test]
    public async Task Get_WhenTheOnlyClosedQuestionIsBeingReplayed_ShouldGiveTheRunBefore()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        var again = await RunAsync(seeded, number: 2);
        await PlayAsync(again, 1, ("guest-a", 0, 2000));
        Board(Sessions(await GetAsync(seeded)).ShouldHaveSingleItem()).ShouldBe([(1, PLOY, 900, 2000)]);

        await Quiz.OpenAsync(again, 1);

        var session = Sessions(await GetAsync(seeded)).ShouldHaveSingleItem();
        Board(session).ShouldBe([(1, PLOY, 850, 3000)]);
        Numbers(session).ShouldBe([1]);
    }

    [Test]
    public async Task Get_WhenMoreThanFiftyPlayed_ShouldGiveTheFirstFiftyAndTheTotal()
    {
        var seeded = await SeedQuizAsync();
        for (var i = 0; i < 52; i++)
        {
            await PlayerAsync(seeded, $"guest-{i}", $"Guest {i}");
        }
        var answers = Enumerable.Range(0, 52).Select(i => ($"guest-{i}", 0, 1000 + (i * 100))).ToArray();
        await PlayAsync(await RunAsync(seeded), 1, answers);

        var session = Sessions(await GetAsync(seeded)).ShouldHaveSingleItem();

        session.GetProperty("players").GetInt32().ShouldBe(52);
        var board = Board(session);
        board.Count.ShouldBe(50);
        board[49].Name.ShouldBe("Guest 49");
    }

    [Test]
    public async Task Get_WhenTheCallerHasWriteAccess_ShouldGiveTheLeaderboard()
    {
        var seeded = await PlayedOnceAsync();
        await ShareAsync(seeded, "write");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);

        var result = await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = seeded.DeckId, slide = seeded.Slide });

        Board(Sessions(result).ShouldHaveSingleItem()).ShouldHaveSingleItem().Name.ShouldBe(PLOY);
    }

    [TestCase("read")]
    [TestCase(null)]
    public async Task Get_WhenTheCallerCannotEdit_ShouldSayTheDeckIsNotFound(string? access)
    {
        var seeded = await PlayedOnceAsync();
        if (access != null)
        {
            await ShareAsync(seeded, access);
        }
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);

        (await SlideCalls.ErrorAsync(agent, "get_poll_results", new { deck = seeded.DeckId, slide = seeded.Slide })).ShouldBe("Deck not found");
    }

    private async Task<Guid> NewestSessionAsync(string deckId)
    {
        using var scope = Factory.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<PrintSessions>().NewestAsync(deckId, CancellationToken.None))!.Value;
    }

    private async Task<SeededPoll> PlayedOnceAsync()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        return seeded;
    }

    private async Task ShareAsync(SeededPoll seeded, string access)
    {
        var response = await SharingApi.PutAsync(
            Client, seeded.DeckId, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access } } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<JsonElement> GetAsync(SeededPoll seeded)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        return await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = seeded.DeckId, slide = seeded.Slide });
    }

    private static IEnumerable<string> Keys(JsonElement element) => element.EnumerateObject().Select(p => p.Name);

    private static IReadOnlyList<JsonElement> Sessions(JsonElement result) => [.. result.GetProperty("sessions").EnumerateArray()];

    private static IReadOnlyList<int> Numbers(JsonElement session)
        => [.. session.GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("number").GetInt32())];

    private static IReadOnlyList<(int Place, string Name, int Points, int TimeMs)> Board(JsonElement session)
        =>
        [
            .. session.GetProperty("leaderboard").EnumerateArray().Select(row => (
                row.GetProperty("place").GetInt32(),
                row.GetProperty("name").GetString()!,
                row.GetProperty("points").GetInt32(),
                row.GetProperty("timeMs").GetInt32())),
        ];
}
