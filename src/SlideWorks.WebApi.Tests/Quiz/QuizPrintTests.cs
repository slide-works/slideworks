using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz in GET /api/render/{id}/print (SW-11 C14). Rows are seeded and every expected number is worked out by hand:
// speed with a 20 s limit gives 850 for a right answer at 3 s.
[TestFixture]
[CancelAfter(60000)]
public class QuizPrintTests : QuizResultsFixture
{
    private const string PLOY = "Ploy";
    private const string NOOR = "Noor";

    [Test]
    public async Task Print_ShouldHoldTheLastRunsLeaderboard()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayerAsync(seeded, "guest-b", NOOR);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000), ("guest-b", 1, 3000));
        await PlayAsync(await RunAsync(seeded, number: 2), 1, ("guest-a", 1, 2000), ("guest-b", 0, 3000));

        var view = await PrintViewAsync(seeded);

        JsonShape.AssertMatches(view, "deck-print.json", ScreenShapes.DeckPrint);
        var quiz = view.GetProperty("quizzes").EnumerateArray().ShouldHaveSingleItem();
        quiz.EnumerateObject().Select(p => p.Name).ShouldBe(["slide", "scoring", "rows", "more"], ignoreOrder: true);
        quiz.GetProperty("slide").GetInt32().ShouldBe(seeded.Slide);
        quiz.GetProperty("scoring").GetString().ShouldBe("speed");
        quiz.GetProperty("more").GetInt32().ShouldBe(0);
        Places(quiz).ShouldBe([(1, NOOR, 850, 3000), (2, PLOY, 0, 2000)]);
        // Nothing beside the place: no answer, and nothing that says which option was right.
        foreach (var row in quiz.GetProperty("rows").EnumerateArray())
        {
            row.EnumerateObject().Select(p => p.Name).ShouldBe(["place", "name", "points", "timeMs"], ignoreOrder: true);
        }
        view.GetProperty("deck").GetRawText().ShouldContain("Who is paged first?");
        view.GetRawText().ShouldNotContain("\"correct\":[");
        view.GetRawText().ShouldNotContain("guest-a");
    }

    [Test]
    public async Task Print_WhenNobodyPlayed_ShouldHaveNoResult()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        (await QuizzesAsync(seeded)).ShouldBeEmpty();

        // A run whose only question is still open has no result yet.
        var run = await RunAsync(seeded);
        var round = await Quiz.OpenAsync(run, 1);
        await Quiz.AnswerAsync(round.Id, "guest-a", 0, 3000);
        (await QuizzesAsync(seeded)).ShouldBeEmpty();

        // The collector: the same rows print once the question closes.
        await Quiz.CloseAsync(round.Id);
        (await QuizzesAsync(seeded)).ShouldHaveSingleItem();
    }

    [Test]
    public async Task Print_WhenTheQuizClosedWithNoPlayers_ShouldHaveNoResult()
    {
        var seeded = await SeedQuizAsync();
        await PlayAsync(await RunAsync(seeded), 1);

        (await QuizzesAsync(seeded)).ShouldBeEmpty();
    }

    [Test]
    public async Task Print_WhenItWasStartedAgainAndNoQuestionClosed_ShouldKeepTheRunBefore()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        await RunAsync(seeded, number: 2);

        var quiz = (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        Places(quiz).ShouldBe([(1, PLOY, 850, 3000)]);
    }

    [Test]
    public async Task Print_WhenTheOnlyClosedQuestionIsBeingReplayed_ShouldKeepTheRunBefore()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        var again = await RunAsync(seeded, number: 2);
        await PlayAsync(again, 1, ("guest-a", 0, 2000));
        Places((await QuizzesAsync(seeded)).ShouldHaveSingleItem()).ShouldBe([(1, PLOY, 900, 2000)]);

        await Quiz.OpenAsync(again, 1);

        Places((await QuizzesAsync(seeded)).ShouldHaveSingleItem()).ShouldBe([(1, PLOY, 850, 3000)]);
    }

    [Test]
    public async Task Print_WhenTheFirstRunsOnlyQuestionIsBeingReplayed_ShouldHaveNoResult()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-a", 0, 3000));
        (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        await Quiz.OpenAsync(run, 1);

        (await QuizzesAsync(seeded)).ShouldBeEmpty();
    }

    [Test]
    public async Task Print_WhenTheTalkStoppedAfterQuestionTwo_ShouldCountThoseTwo()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-a", 0, 3000));
        await PlayAsync(run, 2, ("guest-a", 1, 2000));
        await Quiz.ScheduledAsync(run, 3, Clock.GetUtcNow().AddSeconds(3));
        (await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).EnsureSuccessStatusCode();

        var quiz = (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        Places(quiz).ShouldBe([(1, PLOY, 1750, 5000)]);
    }

    [Test]
    public async Task Print_WhenTheLastTalkDidNotPlayIt_ShouldHaveNoResult()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        (await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromMinutes(30));
        (await Client.PostAsync($"/api/decks/{seeded.DeckId}/live", null)).EnsureSuccessStatusCode();

        (await QuizzesAsync(seeded)).ShouldBeEmpty();
    }

    [Test]
    public async Task Print_WhenPlacesAreSharedAtRowTen_ShouldPrintTenRowsAndCountTheRest()
    {
        var seeded = await SeedQuizAsync();
        var names = Enumerable.Range(1, 9).Select(i => $"Guest {i}").Concat(["สมชาย ใจดี", "ليلى", "Aiko"]).ToList();
        for (var i = 0; i < names.Count; i++)
        {
            await PlayerAsync(seeded, $"guest-{i}", names[i]);
        }
        // Nine right at 1 s, then three who share tenth place.
        var answers = names.Select((_, i) => ($"guest-{i}", 0, i < 9 ? 1000 : 3000)).ToArray();
        await PlayAsync(await RunAsync(seeded), 1, answers);

        var quiz = (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        var rows = Places(quiz);
        rows.Count.ShouldBe(10);
        rows[9].ShouldBe((10, "สมชาย ใจดี", 850, 3000));
        quiz.GetProperty("more").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task Print_WhenTheScoringIsAccuracy_ShouldRankByTime()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayerAsync(seeded, "guest-b", NOOR);
        await PlayAsync(await RunAsync(seeded, scoring: QuizScoringMode.Accuracy), 1, ("guest-a", 0, 5000), ("guest-b", 0, 4000));

        var quiz = (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        quiz.GetProperty("scoring").GetString().ShouldBe("accuracy");
        Places(quiz).ShouldBe([(1, NOOR, 1000, 4000), (2, PLOY, 1000, 5000)]);
    }

    // The page says nobody scored when no row has a point, so the rows stay as they are listed.
    [Test]
    public async Task Print_InAccuracyWhenNobodyHasAPoint_ShouldShareFirst()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayerAsync(seeded, "guest-b", NOOR);
        await PlayAsync(await RunAsync(seeded, scoring: QuizScoringMode.Accuracy), 1, ("guest-a", 1, 5000), ("guest-b", 1, 4000));

        var quiz = (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        Places(quiz).ShouldBe([(1, NOOR, 0, 4000), (1, PLOY, 0, 5000)]);
    }

    // The PDF cache's key is a hash of this whole view.
    [Test]
    public async Task Print_WhenTheCorrectAnswerIsChanged_ShouldChange()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        var round = await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 1, 3000));
        var before = (await PrintViewAsync(seeded)).GetRawText();

        await ChangeAsync(async db => (await db.PollRounds.SingleAsync(r => r.Id == round.Id)).Correct = 2);

        (await PrintViewAsync(seeded)).GetRawText().ShouldNotBe(before);
    }

    [Test]
    public async Task Print_WhenTheSlideIsNoQuizAnyMore_ShouldHaveNoResult()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        await PlayAsync(await RunAsync(seeded), 1, ("guest-a", 0, 3000));
        (await QuizzesAsync(seeded)).ShouldHaveSingleItem();

        await ChangeAsync(async db => (await db.Polls.SingleAsync(p => p.SlideId == seeded.SlideId)).Quiz = null);

        (await QuizzesAsync(seeded)).ShouldBeEmpty();
    }

    // The results page's list follows the same rule.
    [Test]
    public async Task List_WhenARunsOnlyClosedQuestionIsBeingReplayed_ShouldLeaveTheRunOut()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-a", PLOY);
        var first = await RunAsync(seeded);
        await PlayAsync(first, 1, ("guest-a", 0, 3000));
        var again = await RunAsync(seeded, number: 2);
        await PlayAsync(again, 1, ("guest-a", 0, 2000));
        (await RunsAsync(seeded)).ShouldBe([again.Id.ToString(), first.Id.ToString()]);

        await Quiz.OpenAsync(again, 1);

        (await RunsAsync(seeded)).ShouldBe([first.Id.ToString()]);
        (await Client.GetAsync($"{ResultsUrl(seeded.DeckId)}/{again.Id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private async Task<IReadOnlyList<string>> RunsAsync(SeededPoll seeded)
        => [.. (await ReadAsync(ResultsUrl(seeded.DeckId))).GetProperty("sessions").EnumerateArray().Select(s => s.GetProperty("run").GetString()!)];

    private static IReadOnlyList<(int Place, string Name, int Points, int TimeMs)> Places(JsonElement quiz)
        =>
        [
            .. quiz.GetProperty("rows").EnumerateArray().Select(row => (
                row.GetProperty("place").GetInt32(),
                row.GetProperty("name").GetString()!,
                row.GetProperty("points").GetInt32(),
                row.GetProperty("timeMs").GetInt32())),
        ];

    private async Task<IReadOnlyList<JsonElement>> QuizzesAsync(SeededPoll seeded)
        => [.. (await PrintViewAsync(seeded)).GetProperty("quizzes").EnumerateArray()];

    private async Task<JsonElement> PrintViewAsync(SeededPoll seeded)
    {
        var token = Factory.Services.GetRequiredService<IRenderTokens>().Issue(seeded.DeckId, RenderPurpose.Print);
        using var browser = ClientFor(TestUser.Anonymous);
        browser.DefaultRequestHeaders.Add("X-Render-Token", token);
        var response = await browser.GetAsync($"/api/render/{seeded.DeckId}/print");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
