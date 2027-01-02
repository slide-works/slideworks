using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.SessionResults;

// A talk with real answers from all four sources (SW-12 K4), read with nothing stood in: through the page's route,
// get_results and the CSV.
[TestFixture]
[CancelAfter(120000)]
public class ResultsRealPathTests : PollTestFixture
{
    private const int PICK_SLIDE = 2;
    private const int TYPED_SLIDE = 3;
    private const int WALL_SLIDE = 4;
    private const int CLOUD_SLIDE = 5;
    private const int QUIZ_SLIDE = 6;
    private const int QA_SLIDE = 7;
    private static readonly int[] _hidden = [2, 51, 103];

    private readonly SqlCommandCounter _sql = new();

    private QuickPollSeed Quick => new(Factory.Services);

    private QuizRowSeed Quiz => new(Factory.Services);

    private QaRowSeed Qa => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services) => _sql.AddTo(services);

    [Test]
    public async Task Route_WhenEverySourceHasAnswers_ShouldGiveThemWithTheSameNumberOfQueries()
    {
        var few = await SeedTalkAsync(await SeedDeckAsync(), guests: 3, typed: 3);
        var many = await SeedTalkAsync(await SeedDeckAsync(), guests: 30, typed: 60);

        var (_, fewQueries) = await ViewAsync(few);
        var (view, manyQueries) = await ViewAsync(many);

        var questions = view.GetProperty("questions").EnumerateArray().ToList();
        questions.Select(q => q.GetProperty("slide").GetInt32()).ShouldBe([PICK_SLIDE, TYPED_SLIDE, WALL_SLIDE, CLOUD_SLIDE, QUIZ_SLIDE, QA_SLIDE]);
        var answers = questions.Select(q => q.GetProperty("rounds")[0].GetProperty("answers")).ToList();
        answers.Select(a => a.GetProperty("kind").GetString()).ShouldBe(["choices", "texts", "texts", "words", "quiz", "questions"]);
        answers[0].GetProperty("options").EnumerateArray().Select(o => o.GetProperty("count").GetInt32()).ShouldBe([15, 15]);
        answers[1].GetProperty("total").GetInt32().ShouldBe(60);
        answers[2].GetProperty("total").GetInt32().ShouldBe(60 - _hidden.Count(n => n <= 60));
        answers[3].GetProperty("words")[0].GetProperty("count").GetInt32().ShouldBe(30);
        answers[4].GetProperty("questions")[0].GetProperty("answered").GetInt32().ShouldBe(30);
        answers[5].GetProperty("total").GetInt32().ShouldBe(30);
        view.GetProperty("joined").GetInt32().ShouldBe(30);
        fewQueries.ShouldBeGreaterThan(0);
        manyQueries.ShouldBe(fewQueries);
    }

    [Test]
    public async Task GetResults_WhenEveryPartIsReal_ShouldGiveTheNewestTalkAndPageItsRounds()
    {
        const int typed = 155;
        var deck = await SeedDeckAsync();
        var older = await SeedTalkAsync(deck, guests: 2, typed: 2);
        // The host's clock stands still, and the talks need different starts.
        Clock.Advance(TimeSpan.FromMinutes(1));
        var newest = await SeedTalkAsync(deck, guests: 3, typed: typed);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        var result = await SlideCalls.OkAsync(agent, "get_results", new { deck = deck.Id });

        result.GetProperty("talk").GetProperty("id").GetString().ShouldBe(newest.SessionId.ToString());
        result.GetProperty("otherTalks").EnumerateArray().Select(t => t.GetProperty("id").GetString()).ShouldBe([older.SessionId.ToString()]);
        var rounds = result.GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("rounds")[0]).ToList();
        rounds.Select(r => r.GetProperty("answers").GetProperty("kind").GetString())
            .ShouldBe(["choices", "texts", "texts", "words", "quiz", "questions"]);
        foreach (var (round, expected) in new[]
        {
            (rounds[1], Enumerable.Range(1, typed)),
            (rounds[2], Enumerable.Range(1, typed).Except(_hidden)),
        })
        {
            var first = Numbers(round.GetProperty("answers"));
            first.Count.ShouldBe(50);
            var read = new List<int>(first);
            int? after = first[^1];
            var pages = 0;
            while (after is { } from)
            {
                var page = await SlideCalls.OkAsync(agent, "get_results", new { deck = deck.Id, round = round.GetProperty("id").GetString(), after = from });
                read.AddRange(Numbers(page));
                var next = page.GetProperty("next");
                after = next.ValueKind == JsonValueKind.Null ? null : next.GetInt32();
                (++pages).ShouldBeLessThan(5);
            }
            read.ShouldBe(expected);
        }
    }

    [Test]
    public async Task Csv_WhenDownloaded_ShouldHoldTheTalksAnswersAndNobody()
    {
        var talk = await SeedTalkAsync(await SeedDeckAsync(), guests: 3, typed: 3);

        using var response = await Client.GetAsync($"{Url(talk)}/csv");

        var text = Encoding.UTF8.GetString(await response.Content.ReadAsByteArrayAsync());
        response.StatusCode.ShouldBe(HttpStatusCode.OK, text);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("text/csv");
        var lines = text.Split("\r\n");
        lines[0].ShouldEndWith("slide,type,question,round,answer,count,value");
        lines.ShouldContain("2,poll,Pick one?,1,A,2,");
        lines.ShouldContain("3,poll,Typed?,1,Typed 001,1,");
        lines.ShouldContain("4,openText,What would help?,1,Answer 1,1,");
        lines.ShouldContain("5,wordCloud,How do you feel?,1,calm,3,");
        lines.ShouldContain("6,quiz,Who is paged first?,1,The primary,3,");
        lines.ShouldContain("7,qa,Ask away,1,Question 1,0,");
        foreach (var secret in new[] { "guest-", "Player", "HIDDEN", "Answer 2," })
        {
            text.ShouldNotContain(secret);
        }
    }

    private static List<int> Numbers(JsonElement texts) => [.. texts.GetProperty("answers").EnumerateArray().Select(a => a.GetProperty("number").GetInt32())];

    private static string Url(Talk talk) => $"/api/decks/{talk.DeckId}/results/{talk.SessionId}";

    // The page's read of the talk and the number of commands its request ran.
    private async Task<(JsonElement View, int Queries)> ViewAsync(Talk talk)
    {
        _sql.Reset();
        using var response = await Client.GetAsync(Url(talk));
        var queries = _sql.RequestCountOf(Url(talk));
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>(), queries);
    }

    // A deck of SignedInAs with a slide for each source, after a quote.
    private async Task<Deck> SeedDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var id = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, id, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, id, "poll", """{"question":"Pick one?","options":["A","B"]}""");
        await DeckSeed.AddSlideAsync(agent, id, "poll", """{"question":"Typed?","options":["A","B"]}""");
        await DeckSeed.AddSlideAsync(agent, id, "open-text", """{"question":"What would help?"}""");
        await DeckSeed.AddSlideAsync(agent, id, "word-cloud", """{"question":"How do you feel?"}""");
        await DeckSeed.AddSlideAsync(agent, id, "poll", """{"question":"Quiz?","options":["A","B"]}""");
        await DeckSeed.AddSlideAsync(agent, id, "qa", """{"title":"Ask away"}""");
        Dictionary<int, Guid> slides;
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            slides = await db.Slides.Where(s => s.DeckId == id).ToDictionaryAsync(s => s.Position + 1, s => s.Id);
        }
        await Rows.SettingsAsync(slides[TYPED_SLIDE], PollSettings.Default with { Answers = PollAnswersForm.Text });
        await Quiz.QuizAsync(slides[QUIZ_SLIDE]);
        return new Deck(id, slides);
    }

    // One ended talk of the deck. guests join, pick, send a word, play the quiz and ask; typed answers are in the typed
    // poll and on the wall, where some are hidden.
    private async Task<Talk> SeedTalkAsync(Deck deck, int guests, int typed)
    {
        Guid session;
        using (var live = await Client.PostAsync($"/api/decks/{deck.Id}/live", null))
        {
            live.EnsureSuccessStatusCode();
            session = Guid.Parse((await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString()!);
        }

        // A talk has one slide's round open at a time.
        var pick = await Rows.RoundAsync(deck.Slides[PICK_SLIDE], session);
        for (var n = 1; n <= guests; n++)
        {
            await Rows.AnswerAsync(pick.Id, $"guest-{n}", (n - 1) % 2);
        }
        await Rows.CloseAsync(pick.Id, joinedAtClose: guests);
        var text = await Rows.RoundAsync(deck.Slides[TYPED_SLIDE], session);
        for (var n = 1; n <= typed; n++)
        {
            await Rows.TextAsync(text.Id, $"guest-{n:000}", $"Typed {n:000}");
        }
        await Rows.CloseAsync(text.Id, joinedAtClose: typed);

        var wall = await OpenAsync(deck, WALL_SLIDE);
        for (var n = 1; n <= typed; n++)
        {
            await Quick.EntryAsync(wall, $"guest-{n}", _hidden.Contains(n) ? $"HIDDEN {n}" : $"Answer {n}", hidden: _hidden.Contains(n));
        }
        await Quick.CloseOpenRoundAsync(wall);
        var cloud = await OpenAsync(deck, CLOUD_SLIDE);
        for (var n = 1; n <= guests; n++)
        {
            await Quick.EntryAsync(cloud, $"guest-{n}", "calm");
        }
        await Quick.EntryAsync(cloud, "guest-1", "HIDDENWORD", hidden: true, position: 1);
        await Quick.CloseOpenRoundAsync(cloud);

        for (var n = 1; n <= guests; n++)
        {
            await Quiz.PlayerAsync(session, $"guest-{n}", $"Player {n}");
        }
        var question = await Quiz.OpenAsync(await Quiz.RunAsync(deck.Slides[QUIZ_SLIDE], session), 1);
        for (var n = 1; n <= guests; n++)
        {
            await Quiz.AnswerAsync(question.Id, $"guest-{n}", 0, 1000 * n);
        }
        await Quiz.CloseAsync(question.Id);

        Guid asked;
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            // The round that going live opened.
            asked = await db.PollRounds.Where(r => r.SessionId == session && r.Kind == PollKind.Qa).Select(r => r.Id).SingleAsync();
            db.AudienceJoins.AddRange(Enumerable.Range(1, guests)
                .Select(n => new AudienceJoin { SessionId = session, GuestId = $"guest-{n}", JoinedAt = Clock.GetUtcNow() }));
            await db.SaveChangesAsync();
        }
        for (var n = 1; n <= guests; n++)
        {
            await Qa.QuestionAsync(asked, $"Question {n}");
        }

        (await Client.DeleteAsync($"/api/decks/{deck.Id}/live")).EnsureSuccessStatusCode();
        return new Talk(deck.Id, session);
    }

    // Opens the slide's word cloud or open text through the presenter's route and gives the round's id, which no view of it
    // names.
    private async Task<Guid> OpenAsync(Deck deck, int slide)
    {
        using var response = await Client.PostAsync($"/api/decks/{deck.Id}/slides/{slide}/response/open", null);
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var asking = deck.Slides[slide];
        return await (
            from round in db.OpenRounds
            join open in db.OpenResponses on round.OpenResponseId equals open.Id
            where open.SlideId == asking && round.ClosedAt == null
            select round.Id).SingleAsync();
    }

    private sealed record Deck(string Id, IReadOnlyDictionary<int, Guid> Slides);

    private sealed record Talk(string DeckId, Guid SessionId);
}
