using System.Net;
using System.Text.Json;
using ModelContextProtocol.Protocol;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;
using static Microsoft.Playwright.Assertions;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// From data to a picture on a saved slide (SW-1720), across two pods.
[TestFixture]
[CancelAfter(240_000)]
public class ServerPreviewsPictureJourney : ServerPreviewsJourney
{
    // The waterfall sample of contracts/pictures/waterfall.md.
    private const string WATERFALL = """
        {"kind":"waterfall","slot":"image","surface":"light","data":{"start":{"label":"January","value":2480},
         "steps":[{"label":"Smaller images","change":-520},{"label":"Edge cache","change":-610},{"label":"Old scripts removed","change":-390},
         {"label":"Consent banner","change":140},{"label":"Batched queries","change":-280}],
         "end":{"label":"December"},"unit":"ms","better":"down"}}
        """;

    // Criteria: image_guide draws a waterfall on the server, add_slide uses its id, and the player on the other pod shows the
    // deck's own copy of it. Before a slide uses it the picture is at no image address, and once one deck has it, another
    // can't use its id.
    [Test]
    public async Task ImageGuide_WhenUsedInASlide_ShouldShowInThePlayer()
    {
        await using var agent = await Pods.A.ConnectAgentAsync(TestUser.Sam);
        var deck = await CreateDeckAsync("Page load");
        var second = await CreateDeckAsync("Another talk");

        var (answer, pictures) = await CallForPicturesAsync(agent, "image_guide", new()
        {
            ["deck"] = deck,
            ["picture"] = JsonSerializer.Deserialize<JsonElement>(WATERFALL),
        });

        var picture = pictures.ShouldHaveSingleItem();
        var id = answer.GetProperty("id").GetString().ShouldNotBeNull();
        var size = (Width: answer.GetProperty("width").GetInt32(), Height: answer.GetProperty("height").GetInt32());
        AgentSeed.PngSize(picture).ShouldBe(size);
        (await HasMoreThanOneColourAsync(picture)).ShouldBeTrue("the waterfall isn't blank");
        using var sam = HttpAs(Pods.B, TestUser.Sam);
        using var draft = await sam.GetAsync($"/api/images/{id}");
        draft.StatusCode.ShouldBe(HttpStatusCode.NotFound, "no deck has the picture yet");

        await AgentSeed.CallAsync(agent, "add_slide", SlideWith(deck, id));

        (await sam.GetByteArrayAsync($"/api/images/{id}")).ShouldBe(picture, "the deck's copy is the picture that was drawn");
        await using var context = await OpenAsAsync(Pods.B, TestUser.Sam);
        var page = await context.NewPageAsync();
        var player = new PlayerPage(page);
        await player.GotoAsync(deck);
        await Expect(player.Count).ToHaveTextAsync("1 / 1");
        await Expect(player.Image(1)).ToHaveAttributeAsync("src", new System.Text.RegularExpressions.Regex($"/api/images/{id}"));
        await player.ImageLoadedAsync(1);
        (await player.Image(1).EvaluateAsync<int>("img => img.naturalWidth")).ShouldBe(size.Width);

        var refused = await agent.CallToolAsync("add_slide", SlideWith(second, id));
        var why = refused.Content.OfType<TextContentBlock>().Single().Text;
        (refused.IsError ?? false).ShouldBeTrue(why);
        why.ShouldContain($"unknown image {id}");

        async Task<string> CreateDeckAsync(string title)
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
            return created.GetProperty("deck").GetString().ShouldNotBeNull();
        }
    }

    private static Dictionary<string, object?> SlideWith(string deck, string image) => new()
    {
        ["deck"] = deck,
        ["layout"] = "image",
        ["slots"] = new { headline = "Where the time went", image = new { image, alt = "A waterfall of page load time" } },
    };
}
