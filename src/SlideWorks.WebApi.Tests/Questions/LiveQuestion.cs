using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// A live deck whose slide 2 was added with add_slide as a question (or a poll), with no round yet and the presenter on
// slide 1. Edits go through update_slide as an agent, and the rounds are read back from the database.
internal sealed record LiveQuestion(WebApplicationFactory<ApiMarker> Factory, string Deck, Guid SlideId, Guid SessionId, string Code, string Layout)
{
    public const int SLIDE = 2;

    public const int OTHER = 1;

    public static readonly string[] STATEMENTS = ["We know our users", "We ship small"];

    public static string Scales(int max = 5, int min = 1, string? minLabel = null, string question = "How true is this?", string[]? statements = null)
        => JsonSerializer.Serialize(
            new { question, statements = statements ?? STATEMENTS, min, max, minLabel },
            new JsonSerializerOptions { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull });

    public static async Task<LiveQuestion> CreateAsync(
        WebApplicationFactory<ApiMarker> factory, HttpClient owner, TestUser user, string layout = "scales", string? slots = null, object? poll = null)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(factory, user);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
        using var parsed = JsonDocument.Parse(slots ?? Scales());
        // A poll of null is not the same as none: the tool refuses it.
        object args = poll is null ? new { deck, layout, slots = parsed.RootElement } : new { deck, layout, slots = parsed.RootElement, poll };
        await SlideCalls.OkAsync(agent, "add_slide", args);

        var response = await owner.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        var live = await response.Content.ReadFromJsonAsync<JsonElement>();
        var sessionId = Guid.Parse(live.GetProperty("sessionId").GetString()!);
        var code = live.GetProperty("code").GetString()!;

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slideId = await db.Slides.AsNoTracking().Where(s => s.DeckId == deck && s.DeletedAt == null && s.Position == SLIDE - 1).Select(s => s.Id).SingleAsync();
        return new LiveQuestion(factory, deck, slideId, sessionId, code, layout);
    }

    // Moves the presenter as SW-4's registry does, so the real arrival rule runs.
    public Task MoveAsync(int slide) => PollSeed.MoveAsync(Factory.Services, Deck, slide);

    // Every round of the slide in the session, by number.
    public async Task<IReadOnlyList<PollRound>> RoundsAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollRounds.AsNoTracking().Where(r => r.SlideId == SlideId && r.SessionId == SessionId).OrderBy(r => r.Number).ToListAsync();
    }

    // update_slide on slide 2 at its current revision: the tool's error text, or null when it was saved.
    public async Task<string?> EditAsync(string slots, string? layout = null)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var revision = (await SlideCalls.SlidesAsync(agent, Deck))[SLIDE - 1].GetProperty("revision").GetInt64();
        using var parsed = JsonDocument.Parse(slots);
        var (isError, json) = await agent.CallToolAsync("update_slide", new { deck = Deck, slide = SLIDE, revision, slots = parsed.RootElement, layout = layout ?? Layout });
        return isError ? json.GetString() : null;
    }
}
