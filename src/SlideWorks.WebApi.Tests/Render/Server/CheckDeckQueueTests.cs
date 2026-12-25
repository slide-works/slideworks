using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Render.Server;

// check_deck with server previews on measures through the queue, which can be full.
[TestFixture]
[CancelAfter(60000)]
public class CheckDeckQueueTests : PreviewsOnFixture
{
    private readonly FakeServerDraws _draws = new();

    protected override Action<IServiceCollection>? ConfigureTestServices
    {
        get
        {
            var queue = base.ConfigureTestServices;
            return services =>
            {
                queue!(services);
                FakeStoredSlideChecks.Register(services);
                services.AddSingleton<IServerDraws>(_draws);
            };
        }
    }

    [Test]
    public async Task Call_WhenTheQueueIsBusy_ShouldKeepTheStoredChecks()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        foreach (var quote in (string[])["One.", "Two.", "Three."])
        {
            await DeckSeed.AddQuoteAsync(agent, deck, quote);
        }
        Factory.Services.GetRequiredService<FakeStoredSlideChecks>()
            .FindingsFor(3, new SlideFinding(3, FindingRule.Fit, FindingSeverity.Error, FindingSource.Stored, "quote", "Shorten it."));
        _draws.Findings = [new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "quote", "Cut it.")];
        _draws.Failure = call => call.EndsWith(":2", StringComparison.Ordinal) ? new DrawBusyException() : null;

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("measured").GetBoolean().ShouldBeFalse();
        json.GetProperty("error").GetString().ShouldBe("Rendering stopped at slide 2, so slides 2 and 3 have only the stored checks.");
        json.GetProperty("findings").EnumerateArray().Select(f => $"{f.GetProperty("slide").GetInt32()} {f.GetProperty("source").GetString()}")
            .ShouldBe(["1 measured", "3 stored"]);
        _draws.Calls.ShouldBe([$"slide:{deck}:1", $"slide:{deck}:2"]);
    }
}
