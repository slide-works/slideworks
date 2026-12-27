using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// A quiz written by an agent (C6): the quiz object on add_slide and add_slides, its defaults and refusals, and the poll
// tools turned away from it.
[TestFixture]
[CancelAfter(60000)]
public class QuizSlideTests : ApiTestFixture
{
    private static readonly int[] CORRECT = [1, 2, 1];

    [Test]
    public async Task Add_WhenCorrectIsShort_ShouldSayHowMany()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = new
        {
            title = "On-call basics",
            questions = Enumerable.Range(1, 20).Select(n => new { question = $"Question {n}?", options = new[] { "Yes", "No" } }),
        };

        var error = await SlideCalls.ErrorAsync(agent, "add_slide",
            new { deck, layout = "quiz", slots, quiz = new { correct = Enumerable.Repeat(1, 19) } });

        error.ShouldBe("quiz.correct: expected 20 numbers, one per question");
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [TestCase(null, "quiz.correct: expected 3 numbers, one per question")]
    [TestCase("""{"scoring":"speed"}""", "quiz.correct: expected 3 numbers, one per question")]
    [TestCase("""{"correct":"1,2,1"}""", "quiz.correct: expected 3 numbers, one per question")]
    [TestCase("""{"correct":[1,3,1]}""", "quiz.correct[1]: must be 1 to 2")]
    [TestCase("""{"correct":[0,1,1]}""", "quiz.correct[0]: must be 1 to 3")]
    [TestCase("""{"correct":[1,1,"2"]}""", "quiz.correct[2]: must be 1 to 2")]
    [TestCase("""{"correct":[1,2,1],"scoring":"fast"}""", "quiz.scoring: must be one of 'speed', 'accuracy'")]
    [TestCase("""{"correct":[1,2,1],"limit":4}""", "quiz.limit: must be 5 to 600 seconds")]
    [TestCase("""{"correct":[1,2,1],"limit":601}""", "quiz.limit: must be 5 to 600 seconds")]
    [TestCase("""{"correct":[1,2,1],"opens":"later"}""", "quiz.opens: must be one of 'onArrival', 'manual'")]
    [TestCase("""{"correct":[1,2,1],"answer":2}""", "quiz.answer: unknown field; give scoring, limit, opens or correct")]
    [TestCase("""[1,2,1]""", "quiz: an object of scoring, limit, opens and correct")]
    public async Task Add_WhenTheQuizObjectIsWrong_ShouldSayWhatIsAllowed(string? quiz, string expected)
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(QuizRowSeed.SLOTS);
        using var given = JsonDocument.Parse(quiz ?? "null");
        object call = quiz is null
            ? new { deck, layout = "quiz", slots = slots.RootElement }
            : new { deck, layout = "quiz", slots = slots.RootElement, quiz = given.RootElement };

        (await SlideCalls.ErrorAsync(agent, "add_slide", call)).ShouldBe(expected);

        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenTheQuizObjectHasSeveralMistakes_ShouldListThemAll()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(QuizRowSeed.SLOTS);

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", new
        {
            deck,
            layout = "quiz",
            slots = slots.RootElement,
            quiz = new { scoring = "fast", limit = 1, opens = "later", correct = new[] { 4, 3, 1 } },
        });

        error.ShouldBe("quiz.scoring: must be one of 'speed', 'accuracy'; quiz.limit: must be 5 to 600 seconds; "
            + "quiz.opens: must be one of 'onArrival', 'manual'; quiz.correct[0]: must be 1 to 3; quiz.correct[1]: must be 1 to 2");
    }

    [Test]
    public async Task Write_WhenTheSlotsAndTheQuizObjectAreWrong_ShouldListBoth()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = new { questions = new object[] { new { question = "Ready?", options = new[] { "Yes", "No" }, correct = 1 } } };
        const string Expected = "quiz.questions[0].correct: unknown field; correct answers never go in slots: send them in the quiz argument, as quiz.correct; "
            + "quiz.title: required; quiz.limit: must be 5 to 600 seconds; quiz.correct[0]: must be 1 to 2";
        var quiz = new { limit = 1, correct = new[] { 3 } };

        var added = await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "quiz", slots, quiz });
        var batch = await SlideCalls.OkAsync(agent, "add_slides", new { deck, slides = new[] { new { layout = "quiz", slots, quiz } } });
        await AddQuizAsync(agent, deck, new { correct = CORRECT });
        var revision = (await SlideCalls.SlidesAsync(agent, deck))[0].GetProperty("revision").GetInt64();
        var updated = await SlideCalls.ErrorAsync(agent, "update_slide", new { deck, slide = 1, revision, slots, quiz });

        foreach (var error in new[] { added, batch.GetProperty("slides")[0].GetProperty("error").GetString()!, updated })
        {
            error.Split("; ").Order(StringComparer.Ordinal).ShouldBe(Expected.Split("; ").Order(StringComparer.Ordinal));
        }
    }

    [Test]
    public async Task Add_WhenThereAreMoreThanTwentyMistakes_ShouldSayHowManyMore()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = new
        {
            title = "On-call basics",
            questions = Enumerable.Range(1, 20).Select(n => new { question = $"Question {n}?", options = new[] { "Yes", "No" } }),
        };

        var error = await SlideCalls.ErrorAsync(agent, "add_slide",
            new { deck, layout = "quiz", slots, quiz = new { limit = 1, correct = Enumerable.Repeat(3, 20) } });

        error.Split("; ").Length.ShouldBe(21);
        error.ShouldEndWith("…and 1 more");
    }

    [TestCase("speed", 20)]
    [TestCase("accuracy", 60)]
    public async Task Add_WhenAccuracy_ShouldGetSixtySeconds(string scoring, int limit)
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var added = await AddQuizAsync(agent, deck, new { scoring, correct = CORRECT });

        var quiz = added.GetProperty("quiz");
        quiz.GetProperty("scoring").GetString().ShouldBe(scoring);
        quiz.GetProperty("limit").GetInt32().ShouldBe(limit);
        quiz.GetProperty("opens").GetString().ShouldBe("onArrival");
        (await StoredAsync(deck)).Single().Limit.ShouldBe(limit);
    }

    [Test]
    public async Task Add_WhenEverySettingIsGiven_ShouldStoreThem()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);

        await AddQuizAsync(agent, deck, new { scoring = "accuracy", limit = 5, opens = "manual", correct = CORRECT });

        var stored = (await StoredAsync(deck)).Single();
        (stored.Scoring, stored.Limit, stored.Opens).ShouldBe((QuizScoringMode.Accuracy, 5, PollOpens.Manual));
        stored.Correct.ShouldBe(CORRECT);
    }

    [Test]
    public async Task AddSlides_ShouldStoreEachQuiz()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(QuizRowSeed.SLOTS);
        var content = slots.RootElement;

        var added = await SlideCalls.OkAsync(agent, "add_slides", new
        {
            deck,
            slides = new object[]
            {
                new { layout = "quiz", slots = content, quiz = new { correct = CORRECT } },
                new { layout = "quiz", slots = content },
                new { layout = "quote", slots = new { quote = "Ship it", attribution = "Sam Rivera" }, quiz = new { correct = CORRECT } },
                new { layout = "quiz", slots = content, quiz = new { scoring = "accuracy", correct = new[] { 3, 1, 2 } } },
            },
        });

        var entries = added.GetProperty("slides").EnumerateArray().ToList();
        entries[0].GetProperty("quiz").GetProperty("limit").GetInt32().ShouldBe(20);
        entries[1].GetProperty("error").GetString().ShouldBe("quiz.correct: expected 3 numbers, one per question");
        entries[2].GetProperty("error").GetString().ShouldBe("quiz: only on a quiz slide");
        entries[3].GetProperty("quiz").GetProperty("limit").GetInt32().ShouldBe(60);
        var stored = await StoredAsync(deck);
        stored.Count.ShouldBe(2);
        stored[0].Correct.ShouldBe(CORRECT);
        stored[1].Correct.ShouldBe([3, 1, 2]);
    }

    [Test]
    public async Task Add_WhenAPollSlideIsGivenAQuiz_ShouldBeRefused()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await SlideCalls.ErrorAsync(agent, "add_slide",
            new { deck, layout = "poll", slots = new { question = "Ready?", options = new[] { "Yes", "No" } }, quiz = new { correct = new[] { 1 } } });

        error.ShouldBe("quiz: only on a quiz slide");
    }

    [TestCase("open_poll", "slide: slide 1 is a quiz; the presenter runs it")]
    [TestCase("close_poll", "slide: slide 1 is a quiz; the presenter runs it")]
    [TestCase("update_poll", "slide: slide 1 is a quiz; change it with update_slide")]
    [TestCase("add_poll_option", "slide: slide 1 is a quiz; change it with update_slide")]
    public async Task PollTools_WhenTheSlideIsAQuiz_ShouldBeRefused(string tool, string expected)
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddQuizAsync(agent, deck, new { correct = CORRECT });
        object call = tool switch
        {
            "update_poll" => new { deck, slide = 1, limit = 30 },
            "add_poll_option" => new { deck, slide = 1, text = "Nobody" },
            _ => new { deck, slide = 1 },
        };

        (await SlideCalls.ErrorAsync(agent, tool, call)).ShouldBe(expected);
    }

    [Test]
    public async Task RestoreDeck_WhenItHasAQuiz_ShouldKeepItsSettings()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddQuizAsync(agent, deck, new { correct = CORRECT });

        await SlideCalls.OkAsync(agent, "delete_deck", new { deck, confirmed = true });
        await SlideCalls.OkAsync(agent, "restore_deck", new { deck, confirmed = true });

        (await StoredAsync(deck)).Single().Correct.ShouldBe(CORRECT);
    }

    [Test]
    public async Task DeckPage_WhenTheSlideIsAQuiz_ShouldHeadlineItWithItsTitle()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddQuizAsync(agent, deck, new { correct = CORRECT });

        var page = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");

        page.GetProperty("slides")[0].GetProperty("headline").GetString().ShouldBe("On-call basics: what did you learn?");
    }

    [Test]
    public async Task ListLayouts_WhenTheLayoutIsQuiz_ShouldSayHowManyQuestionsFit()
    {
        await using var agent = await AgentAsync();

        var listed = await SlideCalls.OkAsync(agent, "list_layouts", new { });

        var quiz = listed.GetProperty("layouts").EnumerateArray().Single(layout => layout.GetProperty("name").GetString() == "quiz");
        quiz.GetProperty("capacity").EnumerateArray().Single(c => c.GetProperty("slot").GetString() == "questions")
            .GetProperty("fits").GetInt32().ShouldBe(20);
    }

    private Task<McpTestClient> AgentAsync() => McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

    private static async Task<JsonElement> AddQuizAsync(McpTestClient agent, string deck, object quiz)
    {
        using var slots = JsonDocument.Parse(QuizRowSeed.SLOTS);
        return await SlideCalls.OkAsync(agent, "add_slide", new { deck, layout = "quiz", slots = slots.RootElement, quiz });
    }

    // The settings of the deck's quiz slides, in slide order.
    private async Task<IReadOnlyList<QuizSettings>> StoredAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await db.Slides.Where(s => s.DeckId == deck && s.DeletedAt == null)
            .Join(db.Polls, s => (Guid?)s.Id, p => p.SlideId, (s, p) => new { s.Position, p.Quiz })
            .OrderBy(row => row.Position)
            .ToListAsync();
        return stored.Where(row => row.Quiz != null).Select(row => QuizSettings.Read(row.Quiz!)!).ToList();
    }
}
