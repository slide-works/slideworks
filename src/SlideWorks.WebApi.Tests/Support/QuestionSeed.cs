using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support;

// A live deck with a question slide (SW-10) and an open round, for tests only. The deck is PollSeed's, whose poll slide
// already has a settings row; PollRowSeed then makes that slide a question, sets its type's default results and opens
// the round, so nothing here depends on the slide tools knowing a question. The app must run with SettablePresentations,
// as for PollSeed (PollTestFixture).
public static class QuestionSeed
{
    public const string QUESTION = "How true is this of our team today?";

    public static readonly string[] STATEMENTS = ["We know who our users are", "We talk about what went wrong"];

    public static readonly string SCALES = JsonSerializer.Serialize(new { question = QUESTION, statements = STATEMENTS, minLabel = "Not at all", maxLabel = "Completely" });

    public static readonly string RANKING = JsonSerializer.Serialize(new { question = "What should we fix first?", items = new[] { "Slow builds", "Flaky tests", "Old docs" } });

    public static readonly string POINTS = JsonSerializer.Serialize(new { question = "Where should the next month go?", options = new[] { "Speed", "Tests", "Docs" } });

    public static readonly string GRID = JsonSerializer.Serialize(new
    {
        question = "Which ideas are worth doing?",
        items = new[] { "Faster builds", "New docs" },
        x = new[] { "Easy", "Hard" },
        y = new[] { "Small gain", "Big gain" },
    });

    public static readonly string GUESS = JsonSerializer.Serialize(new { question = "How many tests do we have?", lowest = 0, highest = 500 });

    // The picture is no upload: nothing here reads it.
    public static readonly string PIN = JsonSerializer.Serialize(new
    {
        question = "Where does the office need work?",
        image = new { image = "office-plan", alt = "A floor plan of an office" },
    });

    // One message of the scales sample in questions.json, to check a real value's shape against with JsonShape.
    public static JsonElement ScalesSample(string message)
    {
        using var samples = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "questions.json")));
        return samples.RootElement.GetProperty(ScalesQuestion.LAYOUT).GetProperty(message).Clone();
    }

    // The layout's sample slots unless slotsJson is given, and the type's default results unless results is.
    public static async Task<SeededQuestion> CreateAsync(
        WebApplicationFactory<ApiMarker> factory,
        HttpClient owner,
        TestUser ownerUser,
        string layout = ScalesQuestion.LAYOUT,
        string? slotsJson = null,
        PollResults? results = null)
    {
        var type = QuestionTypes.Find(layout) ?? throw new ArgumentException($"{layout} is not a question.", nameof(layout));
        var slide = await PollSeed.CreateAsync(factory, owner, ownerUser);
        var rows = new PollRowSeed(factory.Services);
        await rows.LayoutAsync(slide.SlideId, layout, slotsJson ?? SampleOf(layout));
        await rows.SettingsAsync(slide.SlideId, PollSettings.Default with { Results = results ?? type.DefaultResults });
        var round = await rows.RoundAsync(slide.SlideId, slide.SessionId);
        await factory.Services.GetRequiredService<IAudienceRelay>().RefreshAsync(slide.DeckId);
        return new SeededQuestion(slide, round);
    }

    private static string SampleOf(string layout)
        => new Dictionary<string, string>(StringComparer.Ordinal)
        {
            [ScalesQuestion.LAYOUT] = SCALES,
            [RankingQuestion.LAYOUT] = RANKING,
            [PointsQuestion.LAYOUT] = POINTS,
            [GridQuestion.LAYOUT] = GRID,
            [GuessQuestion.LAYOUT] = GUESS,
            [PinQuestion.LAYOUT] = PIN,
        }.GetValueOrDefault(layout) ?? throw new ArgumentException($"No sample slots for {layout}: pass slotsJson.", nameof(layout));
}
