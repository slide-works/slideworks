using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Mcp;

// What the page tools say of a page shared with the caller, on the wire against the real store.
[TestFixture]
[CancelAfter(60000)]
public class PageSharedToolTests : ApiTestFixture
{
    [Test]
    public async Task Tools_WhenAPageIsSharedWithTheCaller_ShouldTryItAndCallItShared()
    {
        var reader = TestUser.NewApproved();
        var shortName = "s" + Guid.NewGuid().ToString("N")[..13];
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, shortName, visibility: Features.Pages.Visibility.Named);
        await TeamSeed.PagePersonAsync(Factory, id, reader.Email);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, reader, "Claude");
        var token = agent.Tokens.AccessToken;

        var tried = await StructuredAsync(token, "try_page", $$"""{"page":"{{shortName}}"}""");
        var listed = await StructuredAsync(token, "list_pages", """{"scope":"shared"}""");
        var read = await StructuredAsync(token, "get_page", $$"""{"page":"{{id}}"}""");

        tried.GetProperty("page").GetProperty("source").GetString().ShouldBe("shared");
        listed.GetProperty("pages").EnumerateArray().Select(p => (p.GetProperty("id").GetString(), p.GetProperty("source").GetString()))
            .ShouldBe([(id, "shared")]);
        read.GetProperty("page").GetProperty("source").GetString().ShouldBe("shared");
    }

    private async Task<JsonElement> StructuredAsync(string token, string tool, string arguments)
    {
        var result = await McpWire.CallToolAsync(Factory, token, tool, arguments);
        (result.TryGetProperty("isError", out var flag) && flag.GetBoolean()).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent");
    }
}
