using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Questions;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz's title against the start screen's three lines: refused when it is written, and left alone on a quiz that
// was saved with a longer one before the rule.
[TestFixture]
[CancelAfter(60000)]
public class QuizTitleTests : ApiTestFixture
{
    private const string REFUSAL = "quiz.title: title: too much text to fit in 3 lines (it wraps to about 4 even at the smallest size); shorten it";

    private static readonly string _wide = new('W', 120);

    [Test]
    public async Task Add_WhenTheTitleRunsOverTheStartScreen_ShouldSayToShortenIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(Slots(QuizRowSeed.SLOTS, _wide));

        (await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "quiz", slots = slots.RootElement, quiz = new { correct = new[] { 1, 2, 1 } } }))
            .ShouldBe(REFUSAL);

        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task Update_WhenTheTitleIsMadeTooLong_ShouldSayToShortenIt()
    {
        var quiz = await CreateAsync(QuizRowSeed.SLOTS);

        (await quiz.EditAsync(Slots(QuizRowSeed.SLOTS, _wide), "quiz")).ShouldBe(REFUSAL);
    }

    [Test]
    public async Task Update_WhenAnOldTitleIsTooLongAndStays_ShouldSaveTheOtherSlots()
    {
        var old = Slots(QuizRowSeed.SLOTS, _wide);
        var quiz = await CreateAsync(old);
        var changed = JsonNode.Parse(old)!;
        changed["questions"]![0]!["leaderboard"] = false;

        (await quiz.EditAsync(changed.ToJsonString(), "quiz")).ShouldBeNull();
        (await quiz.EditAsync(Slots(old, new string('M', 120)), "quiz")).ShouldStartWith("quiz.title: title: too much text");
    }

    [Test]
    public async Task TranslateSlides_WhenAnOldTitleIsTooLong_ShouldTranslateItsOtherLines()
    {
        var quiz = await CreateAsync(Slots(QuizRowSeed.SLOTS, _wide));
        await new TranslationRowSeed(Factory.Services).SettingsAsync(quiz.Deck, true, "en", "de");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        async Task<object> CallAsync(string path, string text) => new
        {
            deck = quiz.Deck,
            language = "de",
            slides = new[]
            {
                new
                {
                    slide = LiveQuestion.SLIDE,
                    revision = (await SlideCalls.SlidesAsync(agent, quiz.Deck))[LiveQuestion.SLIDE - 1].GetProperty("revision").GetInt64(),
                    lines = new Dictionary<string, string> { [path] = text },
                },
            },
        };

        await SlideCalls.OkAsync(agent, "translate_slides", await CallAsync("/questions/0/options/0", "Ja"));
        (await SlideCalls.ErrorAsync(agent, "translate_slides", await CallAsync("/title", new string('M', 120))))
            .ShouldContain("title: too much text to fit in 3 lines");
        await SlideCalls.OkAsync(agent, "translate_slides", await CallAsync("/title", "Rufbereitschaft"));
    }

    // A live quiz whose slide holds these slots, written straight to its row as one saved before the rule was.
    private async Task<LiveQuestion> CreateAsync(string slotsJson)
    {
        var quiz = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        await new QuizRowSeed(Factory.Services).QuizAsync(quiz.SlideId, slotsJson: slotsJson);
        return quiz with { Layout = "quiz" };
    }

    private static string Slots(string from, string title)
    {
        var root = JsonNode.Parse(from)!;
        root["title"] = title;
        return root.ToJsonString();
    }
}
