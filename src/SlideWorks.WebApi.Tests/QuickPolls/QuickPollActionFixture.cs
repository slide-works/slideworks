using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What the tests of the quick poll actions (SW-619 C5) share: a live deck with the presenter on its quote slide (slide 1,
// the one with no question of its own), the routes, and the rows a refusal must leave as they were. The publisher and the
// gone event are the recording fakes. The app is shared by a fixture: each test makes its own deck.
public abstract class QuickPollActionFixture : PollTestFixture
{
    protected const int SLIDE = 1;

    protected QuickPollSeed Quick => new(Factory.Services);

    protected FakePollPublisher Publisher => Factory.Services.GetRequiredService<FakePollPublisher>();

    protected FakeQuickGonePublisher Gone => Factory.Services.GetRequiredService<FakeQuickGonePublisher>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollPublisher.AddTo(services);
        FakeQuickGonePublisher.AddTo(services);
    }

    protected async Task<SeededPoll> LiveDeckAsync()
    {
        var seeded = await SeedPollAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, SLIDE));
        return seeded;
    }

    protected Task<HttpResponseMessage> StartAsync(string deckId, object? body = null)
        => Client.PostAsJsonAsync($"/api/decks/{deckId}/quick-polls", body ?? new { slide = SLIDE, preset = "yesNo" });

    protected Task<HttpResponseMessage> ActAsync(string deckId, Guid quickId, string action)
        => action == "size"
            ? Client.PostAsJsonAsync($"/api/decks/{deckId}/quick-polls/{quickId}/size", new { small = true })
            : Client.PostAsync($"/api/decks/{deckId}/quick-polls/{quickId}/{action}", null);

    // The poll of a 200 answer to a quick poll action.
    protected static async Task<JsonElement> ViewAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        return JsonDocument.Parse(body).RootElement.GetProperty("poll").Clone();
    }

    // The status of a refused call and its words.
    protected static async Task<(HttpStatusCode Status, string? Error)> RefusalAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        JsonDocument.Parse(body).RootElement.TryGetProperty("error", out var error).ShouldBeTrue($"{(int)response.StatusCode} {body}");
        return (response.StatusCode, error.GetString());
    }

    // A current quick poll in this state, written without the routes: open, or closed with the given answers.
    protected async Task<(QuickPoll Quick, PollRound Round)> OpenAsync(SeededPoll seeded, bool hideResults = false)
    {
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, SLIDE, hideResults: hideResults);
        return (quick, await Quick.RoundAsync(quick.Id));
    }

    protected async Task<QuickPoll> ClosedAsync(SeededPoll seeded, int answers = 1)
    {
        var (quick, round) = await OpenAsync(seeded);
        await AnswerAsync(round.Id, answers);
        await Quick.CloseAsync(round.Id);
        return quick;
    }

    protected async Task AnswerAsync(Guid roundId, int answers)
    {
        for (var i = 0; i < answers; i++)
        {
            await Rows.AnswerAsync(roundId, $"guest-{i}", 0);
        }
    }

    protected async Task<QuickPoll> RowAsync(Guid quickId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId);
    }

    protected async Task<IReadOnlyList<PollRound>> RoundsAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollRounds.AsNoTracking()
            .Where(r => db.Polls.Any(p => p.Id == r.PollId && p.DeckId == deckId && p.Kind == Core.Polls.PollKind.Quick))
            .OrderBy(r => r.Number)
            .ToListAsync();
    }

    protected async Task<string> LatestActivityAsync(string deckId)
        => (await DeckSeed.ActivityAsync(Client, deckId))[0].GetProperty("summary").GetString()!;

    // Everything a refused action must leave alone: the deck's quick polls and rounds, its activity and what was sent.
    protected async Task<string> SnapshotAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var polls = await db.QuickPolls.AsNoTracking().Where(q => q.DeckId == deckId).ToListAsync();
        var rounds = await RoundsAsync(deckId);
        var activity = await DeckSeed.ActivityAsync(Client, deckId);
        return JsonSerializer.Serialize(new
        {
            polls = polls.OrderBy(q => q.Id),
            rounds,
            activity = activity.Count,
            published = Publisher.PublishedFor(deckId).Count,
            gone = Gone.GoneFor(deckId).Count,
        });
    }
}
