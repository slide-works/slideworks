using System.Text.Json;
using ModelContextProtocol.Client;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-2074: an agent reads over MCP, from the server's own browser, what the review page tells the layout's owner.
public class Sw2074CheckLayoutJourneyTests : AcceptanceTest
{
    private const string FITS = ".line { margin: 0; font-size: 40px; color: var(--sw-ink); }";

    // The padding alone takes the text below the safe area.
    private const string TOO_TALL = ".line { margin: 0; padding-top: 900px; font-size: 40px; color: var(--sw-ink); }";

    [Test]
    public async Task Agent_WhenALayoutIsTooTall_ShouldReadWhatItsReviewPageShows()
    {
        await SignIn.AsAsync(Page, TestUser.Sam);
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var id = (await AgentSeed.CallAsync(agent, "create_template", new() { ["name"] = "Checked", ["from"] = "talk" })).GetProperty("template").GetString()!;

        var fits = await AgentSeed.CallAsync(agent, "check_layout", new() { ["template"] = id, ["document"] = Document(FITS) });
        fits.GetProperty("measured").GetBoolean().ShouldBeTrue(fits.ToString());
        fits.GetProperty("passed").GetBoolean().ShouldBeTrue(fits.ToString());

        await ListAsync(agent, id, Document(TOO_TALL));
        var tall = await AgentSeed.CallAsync(agent, "check_layout", new() { ["template"] = id, ["layout"] = "one-line" });

        tall.GetProperty("passed").GetBoolean().ShouldBeFalse(tall.ToString());
        var findings = tall.GetProperty("findings").EnumerateArray().ToList();
        findings.ShouldNotBeEmpty();
        findings.ShouldAllBe(f => f.GetProperty("check").GetString() == "safeArea" && f.GetProperty("render").GetString() == "maximum");
        var box = findings.First(f => f.GetProperty("element").GetString() == "line").GetProperty("box");
        box.GetProperty("bottom").GetInt32().ShouldBeGreaterThan(996);

        var review = new LayoutReviewPage(Page);
        await Page.GotoAsync(new Uri(tall.GetProperty("review_url").GetString()!).PathAndQuery);
        await Expect(review.Status).ToHaveTextAsync("Needs review");
        var shown = await Eventually.ReadAsync(() => review.Reason.InnerTextAsync(), text => text.Contains("safe area", StringComparison.Ordinal));
        foreach (var finding in findings)
        {
            shown.ShouldContain(finding.GetProperty("element").GetString()!);
        }
        await Expect(review.Approve).ToBeDisabledAsync();
    }

    private static async Task ListAsync(McpClient agent, string id, JsonElement document)
    {
        var upload = await AgentSeed.CallAsync(agent, "upload_asset", new() { ["template"] = id, ["kind"] = "layout", ["filename"] = "layout.json" });
        using var http = new HttpClient();
        using var content = new StringContent(document.GetRawText());
        using var put = await http.PutAsync(new Uri(upload.GetProperty("upload_url").GetString()!), content);
        var stored = await put.Content.ReadAsStringAsync();
        put.IsSuccessStatusCode.ShouldBeTrue(stored);
        var asset = JsonDocument.Parse(stored).RootElement.GetProperty("assetId").GetString();
        await AgentSeed.CallAsync(agent, "update_template", new()
        {
            ["template"] = id,
            ["manifest"] = new { customLayouts = new[] { new { name = "one-line", file = asset } } },
        });
    }

    private static JsonElement Document(string css) => JsonSerializer.SerializeToElement(new
    {
        markup = """<p class="line" data-slot="headline"></p>""",
        css,
        slots = new { name = "one-line", description = "One line.", surface = "light", slots = new { headline = new { type = "text", max = 80 } } },
    });
}
