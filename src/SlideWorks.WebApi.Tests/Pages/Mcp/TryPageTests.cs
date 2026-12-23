using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Mcp;

// try_page over the wire against real pages (SW-1600 C2): what it answers, what it refuses, and that it makes no deck.
[TestFixture]
[CancelAfter(60000)]
public class TryPageTests : ApiTestFixture
{
    [Test]
    public async Task TryPage_WhenCalled_ShouldCreateNoDeckAndNeverNameCreateDeckAsAStep()
    {
        var page = await MakePageAsync(Client, "try-no-deck");
        var decks = await DeckCountAsync();

        var result = await CallAsync(new { page });

        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("steps").EnumerateArray().ShouldNotContain(step => step.GetString()!.Contains("create_deck"));
        McpWire.TextOf(result).ShouldContain("Don't call create_deck");
        (await DeckCountAsync()).ShouldBe(decks);
    }

    [Test]
    public async Task TryPage_WhenGivenOnlyText_ShouldPreviewANewPage()
    {
        var result = await CallAsync(new { text = "Three slides about **sprint**." });

        var structured = result.GetProperty("structuredContent");
        structured.TryGetProperty("page", out _).ShouldBeFalse();
        structured.TryGetProperty("url", out _).ShouldBeFalse();
        structured.GetProperty("folder").GetString().ShouldBe("slideworks-previews/new-page");
        structured.GetProperty("renderUrl").GetString().ShouldNotBeNull().ShouldStartWith($"{TestAppFactory.PUBLIC_URL}/render/draft#token=");
        structured.GetProperty("renderUrl").GetString()!.ShouldEndWith("&template=talk&version=0");
        McpWire.TextOf(result).ShouldContain("Three slides about **sprint**.");
    }

    [Test]
    public async Task TryPage_WhenGivenTextOverASavedPage_ShouldUseTheTextAndKeepTheSavedOne()
    {
        var page = await MakePageAsync(Client, "try-over-saved");

        var result = await CallAsync(new { page, text = "Newer words." });

        McpWire.TextOf(result).ShouldContain("## Page\n\nNewer words.\n");
        McpWire.TextOf(result).ShouldNotContain("Saved words.");
        result.GetProperty("structuredContent").GetProperty("folder").GetString().ShouldBe("slideworks-previews/try-over-saved");
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{page}")).GetProperty("text").GetString().ShouldBe("Saved words.");
    }

    [Test]
    public async Task TryPage_WhenGivenNeitherPageNorText_ShouldRefuse()
    {
        var result = await CallAsync(new { });

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("page: give a page, text, or both");
    }

    [TestCase("  ", "text_invalid (text): The text is empty.")]
    [TestCase(null, "text_invalid (text): The text is 50,001 characters. The limit is 50,000.")]
    public async Task TryPage_WhenTheTextIsNotOneAPageCanHold_ShouldRefuse(string? text, string refusal)
    {
        var result = await CallAsync(new { text = text ?? new string('a', 50_001) });

        McpWire.TextOf(result).ShouldBe(refusal);
    }

    [Test]
    public async Task TryPage_WhenTheTemplateIsNotTheCallersToUse_ShouldRefuseInCreateDecksWords()
    {
        var theirs = await TemplateRowSeed.PublishedAsync(Factory, TestUser.Alex, "{}");

        var result = await CallAsync(new { text = "Words.", template = theirs });

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe($"Unknown template '{theirs}'");
    }

    [Test]
    public async Task TryPage_WhenThePageIsSomeoneElsesPrivateOne_ShouldNotFindIt()
    {
        using var alex = ClientFor(TestUser.Alex);
        var page = await MakePageAsync(alex, "alex-only");

        var result = await CallAsync(new { page });

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe($"No page {page}.");
        McpWire.TextOf(result).ShouldNotContain("Saved words.");
    }

    [Test]
    public async Task TryPage_WhenThePageNameWouldBreakOutOfTheScript_ShouldEscapeIt()
    {
        const string Name = "\";process.exit(1)//</script><img onerror=x>";
        using var response = await Client.PostAsJsonAsync("/api/pages", new { name = Name, shortName = "try-hostile", purpose = "Checks.", text = "Saved words." });
        response.EnsureSuccessStatusCode();

        var result = await CallAsync(new { page = "try-hostile" });

        var script = result.GetProperty("structuredContent").GetProperty("previewScript").GetString()!;
        script.ShouldNotContain("</script>");
        script.ShouldNotContain("\";process");
        script.ShouldContain(JsonSerializer.Serialize(Name));
    }

    private async Task<JsonElement> CallAsync(object arguments)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "try_page", JsonSerializer.Serialize(arguments));
    }

    private static async Task<string> MakePageAsync(HttpClient owner, string shortName)
    {
        using var response = await owner.PostAsJsonAsync("/api/pages", new { name = "Sprint data", shortName, purpose = "Checks.", text = "Saved words." });
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private async Task<int> DeckCountAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.Count();
    }
}
