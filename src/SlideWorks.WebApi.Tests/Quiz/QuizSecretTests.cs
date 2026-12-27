using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// Nobody reads a quiz's correct answers by another way than the tools that wrote them (C6): the answers are a run of
// numbers that can't turn up by chance, planted by add_slide and update_slide and looked for in every read of the deck and
// in the logs. The writing tools' own results show that the same look finds it.
[TestFixture]
[CancelAfter(60000)]
public class QuizSecretTests : PollTestFixture
{
    private static readonly int[] CORRECT = [4, 3, 4, 2, 3, 4, 1, 4, 3, 4, 2, 3, 4, 1, 4, 3, 4, 2, 3, 4];

    private static readonly int[] CHANGED = [3, 4, 3, 1, 4, 3, 2, 3, 4, 3, 1, 4, 3, 2, 3, 4, 3, 1, 4, 3];

    private static readonly string[] OPTIONS = ["North", "East", "South", "West"];

    private readonly CapturingLoggerProvider _logs = new();

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<ILoggerFactory>(new LoggerFactory([_logs], new LoggerFilterOptions { MinLevel = LogLevel.Debug }));

    [Test]
    public async Task Correct_ShouldBeInNoReadersResponse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = JsonSerializer.SerializeToElement(new
        {
            title = "On-call basics: what did you learn?",
            questions = CORRECT.Select((_, index) => new { question = $"Which way is question {index + 1}?", options = OPTIONS }),
        });

        var added = (await SlideCalls.OkAsync(agent, "add_slide", new { deck, layout = "quiz", slots, quiz = new { correct = CORRECT } })).GetRawText();
        Holds(added, CORRECT).ShouldBeTrue(added);
        var revision = (await SlideCalls.SlidesAsync(agent, deck))[0].GetProperty("revision").GetInt64();
        var updated = (await SlideCalls.OkAsync(agent, "update_slide",
            new { deck, slide = 1, revision, slots, quiz = new { correct = CHANGED } })).GetRawText();
        Holds(updated, CHANGED).ShouldBeTrue(updated);
        // Refusals that had the answers in hand.
        var refusals = new List<string>
        {
            await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "quiz", slots, quiz = new { correct = CORRECT[..19] } }),
            await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "quiz", slots, quiz = new { correct = CORRECT, limit = 1 } }),
            await SlideCalls.ErrorAsync(agent, "open_poll", new { deck, slide = 1 }),
        };

        await SlideCalls.OkAsync(agent, "set_sharing", new { deck, level = "link" });
        var live = await ReadAsync(await Client.PostAsync($"/api/decks/{deck}/live", null));
        using var parsed = JsonDocument.Parse(live);
        var code = parsed.RootElement.GetProperty("code").GetString()!;
        await MoveAsync(deck, 1);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        using var viewer = ClientFor(TestUser.Anonymous);

        var reads = new List<string>(refusals)
        {
            (await SlideCalls.OkAsync(agent, "get_deck", new { deck })).GetRawText(),
            (await SlideCalls.OkAsync(agent, "get_deck", new { deck, detail = "summary" })).GetRawText(),
            (await SlideCalls.OkAsync(agent, "list_decks", new { })).GetRawText(),
            await ReadAsync(await Client.GetAsync($"/api/decks/{deck}")),
            await ReadAsync(await Client.GetAsync("/api/decks")),
            await ReadAsync(await viewer.GetAsync($"/api/play/{deck}")),
            live,
            (await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code)).GetRawText(),
            await ReadAsync(await guest.GetPollAsync(code), HttpStatusCode.OK, HttpStatusCode.NotFound),
            await RenderAsync(deck, RenderPurpose.Print, $"/api/render/{deck}/print"),
            await RenderAsync(deck, RenderPurpose.Preview, $"/api/render/{deck}"),
        };

        // Each read got something of the deck or an answer of its own, so an empty search would mean something.
        reads.ShouldAllBe(read => read.Length > 0);
        reads.Count(read => read.Contains("Which way is question 1?", StringComparison.Ordinal)).ShouldBeGreaterThanOrEqualTo(5);
        reads.ShouldContain(read => read.Contains("added slide 1", StringComparison.Ordinal));
        reads.ShouldAllBe(read => !Holds(read, CORRECT) && !Holds(read, CHANGED));

        var lines = _logs.Lines;
        lines.ShouldContain(line => line.Contains($"/api/play/{deck}"));
        lines.ShouldContain(line => line.Contains("Microsoft.EntityFrameworkCore.Database.Command") && line.Contains("\"Polls\""));
        lines.Where(line => Holds(line, CORRECT) || Holds(line, CHANGED)).ShouldBeEmpty();
    }

    // The answers as any JSON writes them, however spaced or escaped, or the member that carries them.
    private static bool Holds(string text, int[] answers)
    {
        var plain = new string(text.Where(c => !char.IsWhiteSpace(c) && c != '\\').ToArray());
        return plain.Contains(string.Join(",", answers.Take(7)), StringComparison.Ordinal) || plain.Contains("\"correct\":[", StringComparison.OrdinalIgnoreCase);
    }

    private async Task<string> RenderAsync(string deck, RenderPurpose purpose, string url)
    {
        var token = Factory.Services.GetRequiredService<IRenderTokens>().Issue(deck, purpose);
        using var browser = Factory.CreateClient();
        browser.DefaultRequestHeaders.Add("X-Render-Token", token);
        return await ReadAsync(await browser.GetAsync(url));
    }

    private static async Task<string> ReadAsync(HttpResponseMessage response, params HttpStatusCode[] allowed)
    {
        var body = await response.Content.ReadAsStringAsync();
        (allowed.Length == 0 ? [HttpStatusCode.OK] : allowed).ShouldContain(response.StatusCode, body);
        return body;
    }
}
