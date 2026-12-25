using System.Net;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// A saved deck's preview and its share card, drawn at the same time (SW-1720), across two pods.
[TestFixture]
[CancelAfter(240_000)]
public class ServerPreviewsDeckJourney : ServerPreviewsJourney
{
    // Criteria: while preview_deck on pod A draws three slides asked for out of order, a link preview on pod B asks for the
    // deck's card. Both finish. The numbers and the pictures are in ascending order, and the text says they are all there.
    [Test]
    public async Task PreviewDeck_WhenACardIsDrawnToo_ShouldFinishBoth()
    {
        await using var agent = await Pods.A.ConnectAgentAsync(TestUser.Sam);
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Ship smaller {Guid.NewGuid():N}" });
        var deck = created.GetProperty("deck").GetString().ShouldNotBeNull();
        foreach (var quote in new[] { "Start small.", "Measure what the customer sees.", "Ship it on a quiet day." })
        {
            await AgentSeed.CallAsync(agent, "add_slide", new()
            {
                ["deck"] = deck,
                ["layout"] = "quote",
                ["slots"] = new { quote, attribution = "Sam Rivera" },
            });
        }
        await AgentSeed.CallAsync(agent, "set_sharing", new() { ["deck"] = deck, ["level"] = "link" });
        using var bot = new HttpClient { BaseAddress = new Uri(Pods.B.BaseUrl) };

        var preview = CallForPicturesAsync(agent, "preview_deck", new() { ["deck"] = deck, ["slides"] = new[] { 3, 1, 2 } });
        var card = bot.GetAsync($"/api/cards/{deck}.png");
        await Task.WhenAll(preview, card);

        var (answer, pictures) = await preview;
        Numbers(answer, "slides").ShouldBe([1, 2, 3]);
        answer.GetProperty("images_included").GetInt32().ShouldBe(3, answer.GetRawText());
        answer.GetProperty("instructions").GetString().ShouldNotBeNull()
            .ShouldContain("A picture of every slide asked for is attached to this result.");
        pictures.Count.ShouldBe(3);
        pictures.Select(Convert.ToBase64String).Distinct().Count().ShouldBe(3, "three slides, three different pictures");
        // Each slide asked for on its own draws the same picture, which says which slide each one above is.
        for (var number = 1; number <= 3; number++)
        {
            var (_, alone) = await CallForPicturesAsync(agent, "preview_deck", new() { ["deck"] = deck, ["slides"] = new[] { number } });
            pictures[number - 1].ShouldBe(alone.ShouldHaveSingleItem(), $"picture {number} is slide {number}");
        }

        using var response = await card;
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var png = await response.Content.ReadAsByteArrayAsync();
        AgentSeed.PngSize(png).ShouldBe((1200, 630));
        // A card that failed to draw is answered with the generic one, so this one has to differ from it.
        png.ShouldNotBe(await bot.GetByteArrayAsync("/api/cards/nosuchdeck01.png"), "the deck's own card");
    }
}
