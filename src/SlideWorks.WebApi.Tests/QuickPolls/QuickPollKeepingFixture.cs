using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What the tests of keeping quick polls (SW-619 C9) share: polls already closed with answers, written without the routes,
// the save, list, End and Go live calls, and the deck as an agent reads it. The seeded deck is a quote slide (1), where
// the polls are asked, and a poll slide (2). Each test makes its own deck.
public abstract class QuickPollKeepingFixture : QuickPollActionFixture
{
    protected const string QUESTION = "Who has tried this?";

    // A closed quick poll, dismissed as after Back, asked on that slide, with one answer for each of values: the option a
    // choice got, the score of a rating or the guess of a number. The clock moves on after it, so polls made one after
    // another were asked in that order.
    protected async Task<QuickPoll> AskedAsync(
        SeededPoll deck,
        QuickPreset preset = QuickPreset.YesNo,
        string? question = QUESTION,
        int slide = SLIDE,
        int[]? values = null)
    {
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, slide, preset, question);
        await RoundWithAsync(quick, values ?? [0]);
        await Quick.DismissAsync(quick.Id);
        Clock.Advance(TimeSpan.FromSeconds(1));
        return quick;
    }

    protected async Task RoundWithAsync(QuickPoll quick, params int[] values)
    {
        var round = await Quick.RoundAsync(quick.Id);
        for (var i = 0; i < values.Length; i++)
        {
            if (quick.Preset is QuickPreset.Rating or QuickPreset.Number)
            {
                await Rows.ValuesAsync(round.Id, $"guest-{i}", values[i]);
            }
            else
            {
                await Rows.AnswerAsync(round.Id, $"guest-{i}", values[i]);
            }
        }
        await Quick.CloseAsync(round.Id);
    }

    protected Task<HttpResponseMessage> SaveAsync(string deckId, Guid quickId, string? question = null)
        => Client.PostAsJsonAsync($"/api/decks/{deckId}/quick-polls/{quickId}/save", new { question });

    // The item of a 200 answer to a save.
    protected static async Task<JsonElement> ItemAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        return JsonDocument.Parse(body).RootElement.Clone();
    }

    protected async Task<JsonElement> ListAsync(string deckId)
        => await ItemAsync(await Client.GetAsync($"/api/decks/{deckId}/quick-polls"));

    protected async Task EndTalkAsync(string deckId)
    {
        var response = await Client.DeleteAsync($"/api/decks/{deckId}/live");
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    protected async Task<Guid> GoLiveAsync(string deckId)
    {
        var live = await ItemAsync(await Client.PostAsync($"/api/decks/{deckId}/live", null));
        return Guid.Parse(live.GetProperty("sessionId").GetString()!);
    }

    protected async Task<IReadOnlyList<JsonElement>> SlidesAsync(string deckId)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        return await SlideCalls.SlidesAsync(agent, deckId);
    }

    // Each slide as its layout and its question, in the deck's order.
    protected async Task<IReadOnlyList<string>> DeckAsync(string deckId)
        =>
        [
            .. (await SlidesAsync(deckId)).Select(s => s.GetProperty("slots").TryGetProperty("question", out var question)
                ? $"{s.GetProperty("layout").GetString()} {question.GetString()}"
                : s.GetProperty("layout").GetString()!),
        ];

    protected async Task DeleteSlideAsync(string deckId, int slide)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await SlideCalls.OkAsync(agent, "delete_slide", new { deck = deckId, slide });
    }

    protected async Task<bool> IsLiveAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().AudienceSessions.AnyAsync(s => s.Id == sessionId && s.EndedAt == null);
    }

    protected async Task<AudienceSession> SessionAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().AudienceSessions.AsNoTracking().SingleAsync(s => s.Id == sessionId);
    }
}
