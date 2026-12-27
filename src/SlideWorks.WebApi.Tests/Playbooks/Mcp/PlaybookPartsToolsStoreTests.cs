using System.Text.Json;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// The pair test of the playbook tools with parts (SW-1430 C5): update_playbook and get_playbook over the wire against the
// real playbook, parts and page stores, no fake. Pages and playbooks are seeded with PageRowSeed and PlaybookRowSeed, one
// set per test with its own short names because the database is shared by the fixture.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookPartsToolsStoreTests : ApiTestFixture
{
    [Test]
    public async Task UpdatePlaybook_WhenPartsByShortNameAndPrompt_ShouldSaveAndJoinThem()
    {
        var one = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "parts-one", name: "Rules page", text: "Always use two columns.");
        var two = await PageRowSeed.PageAsync(Factory, TestUser.Mira, "parts-two", name: "Data page", text: "Read the sprint from the board.", visibility: Visibility.Public);
        var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "parts-pb", name: "Parts playbook", prompt: "Then build one slide per story.");

        var updated = await CallAsync(TestUser.Sam, "update_playbook", $$"""{"playbook":"{{playbook}}","parts":["parts-one","prompt","{{two}}"]}""");

        IsError(updated).ShouldBeFalse(updated.GetRawText());
        var read = await CallAsync(TestUser.Sam, "get_playbook", $$"""{"playbook":"{{playbook}}"}""");
        IsError(read).ShouldBeFalse(read.GetRawText());
        var parts = read.GetProperty("structuredContent").GetProperty("playbook").GetProperty("parts").EnumerateArray().ToList();
        parts.Select(p => p.GetProperty("kind").GetString()).ShouldBe(["page", "prompt", "page"]);
        parts[0].GetProperty("pageId").GetString().ShouldBe(one);
        parts[0].GetProperty("shortName").GetString().ShouldBe("parts-one");
        parts[2].GetProperty("pageId").GetString().ShouldBe(two);
        parts[2].GetProperty("owner").GetString().ShouldBe(TestUser.Mira.Name);
        parts.Select(p => p.GetProperty("purpose").GetString()).ShouldBe(["Seeded purpose.", null, "Seeded purpose."]);

        var brief = McpWire.TextOf(read);
        brief.ShouldContain("This prompt is joined from 3 parts.");
        brief.ShouldContain("<!-- part 1 · page parts-one · yours · revision 1 -->\nAlways use two columns.");
        brief.ShouldContain("<!-- part 2 · this playbook's own text -->\nThen build one slide per story.");
        brief.ShouldContain($"<!-- part 3 · page parts-two · by {TestUser.Mira.Name} · revision 1 -->\nRead the sprint from the board.");
        brief.IndexOf("Always use two columns.", StringComparison.Ordinal).ShouldBeLessThan(brief.IndexOf("Then build one slide", StringComparison.Ordinal));
        brief.IndexOf("Then build one slide", StringComparison.Ordinal).ShouldBeLessThan(brief.IndexOf("Read the sprint", StringComparison.Ordinal));
    }

    [Test]
    public async Task UpdatePlaybook_WhenPublicPlaybookGetsAPrivatePage_ShouldRefusePrivatePages()
    {
        await PageRowSeed.PageAsync(Factory, TestUser.Sam, "parts-secret", name: "Secret rules", text: "Keep it quiet.");
        var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "parts-public-pb", name: "Public playbook", visibility: Visibility.Public);

        var result = await CallAsync(TestUser.Sam, "update_playbook", $$"""{"playbook":"{{playbook}}","parts":["parts-secret","prompt"]}""");

        IsError(result).ShouldBeTrue();
        var text = McpWire.TextOf(result);
        text.ShouldStartWith("private_pages: It uses 1 private page, Secret rules. A public playbook can only use public pages");
        text.ShouldContain("makePagesPublic: true");
        var read = await CallAsync(TestUser.Sam, "get_playbook", $$"""{"playbook":"{{playbook}}"}""");
        read.GetProperty("structuredContent").GetProperty("playbook").GetProperty("parts").EnumerateArray()
            .Select(p => p.GetProperty("kind").GetString()).ShouldBe(["prompt"]);
    }

    private async Task<JsonElement> CallAsync(TestUser person, string tool, string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, argumentsJson);
    }

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var flag) && flag.GetBoolean();
}
