using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// A played quiz written as rows (QuizRowSeed's SLOTS), and the reads of its results as the presenter makes them. Every
// seeded stamp moves the app's clock on, so players and runs have an order.
public abstract class QuizResultsFixture : PollTestFixture
{
    protected CommandHook Commands { get; } = new();

    protected QuizRowSeed Quiz => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(Commands));

    protected async Task<SeededPoll> SeedQuizAsync()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        return seeded;
    }

    protected async Task<QuizPlayer> PlayerAsync(SeededPoll seeded, string guest, string name)
    {
        Clock.Advance(TimeSpan.FromSeconds(1));
        return await Quiz.PlayerAsync(seeded.SessionId, guest, name);
    }

    protected async Task<QuizRun> RunAsync(SeededPoll seeded, int number = 1, Core.Polls.Quiz.QuizScoringMode scoring = Core.Polls.Quiz.QuizScoringMode.Speed)
    {
        Clock.Advance(TimeSpan.FromMinutes(1));
        return await Quiz.RunAsync(seeded.SlideId, seeded.SessionId, number, scoring: scoring);
    }

    // One question from its opening to its close, with these answers.
    protected async Task<PollRound> PlayAsync(QuizRun run, int question, params (string Guest, int Pick, int ElapsedMs)[] answers)
    {
        Clock.Advance(TimeSpan.FromSeconds(30));
        var round = await Quiz.OpenAsync(run, question);
        foreach (var (guest, pick, elapsedMs) in answers)
        {
            await Quiz.AnswerAsync(round.Id, guest, pick, elapsedMs);
        }
        return await Quiz.CloseAsync(round.Id);
    }

    protected async Task ChangeAsync(Func<AppDbContext, Task> change)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await change(db);
        await db.SaveChangesAsync();
    }

    protected static string ResultsUrl(string deckId) => $"/api/decks/{deckId}/quiz-results";

    protected async Task<JsonElement> ReadAsync(string url)
    {
        var response = await Client.GetAsync(url);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    protected Task<JsonElement> RunResultsAsync(SeededPoll seeded, QuizRun run) => ReadAsync($"{ResultsUrl(seeded.DeckId)}/{run.Id}");

    protected static IReadOnlyList<(string Name, int Place, int Points, int TimeMs)> People(JsonElement results)
        =>
        [
            .. results.GetProperty("people").EnumerateArray().Select(p => (
                p.GetProperty("name").GetString()!,
                p.GetProperty("place").GetInt32(),
                p.GetProperty("points").GetInt32(),
                p.GetProperty("timeMs").GetInt32())),
        ];

    protected static IReadOnlyList<string> Asked(JsonElement results)
        => [.. results.GetProperty("questions").EnumerateArray().Select(q => q.GetProperty("question").GetString()!)];

    // Each answer of one person as "pick/right/ms", with "-" for none.
    protected static IReadOnlyList<string> AnswersOf(JsonElement results, string name)
        =>
        [
            .. results.GetProperty("people").EnumerateArray().Single(p => p.GetProperty("name").GetString() == name)
                .GetProperty("answers").EnumerateArray().Select(Answer),
        ];

    private static string Answer(JsonElement answer)
    {
        if (answer.GetProperty("pick").ValueKind == JsonValueKind.Null)
        {
            return "-";
        }
        var result = answer.GetProperty("right").GetBoolean() ? "right" : "wrong";
        return $"{answer.GetProperty("pick").GetInt32()}/{result}/{answer.GetProperty("elapsedMs").GetInt32()}";
    }
}
