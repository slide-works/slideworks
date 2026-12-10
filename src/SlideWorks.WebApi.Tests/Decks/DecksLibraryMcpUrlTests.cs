using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// The connect card copies SLIDEWORKS_MCP_URL. The OAuth resource stays {public URL}/mcp.
[TestFixture]
public class DecksLibraryMcpUrlTests : ApiTestFixture
{
    private const string ADVERTISED = "https://mcp-gateway.example/slide-works/mcp";

    protected override Dictionary<string, string?> ExtraConfig => new() { [PublicUrls.MCP_URL_KEY] = ADVERTISED };

    [Test]
    public async Task Get_WhenMcpUrlSet_ShouldCopyThatAddressAndLeaveTheResource()
    {
        using var mira = ClientFor(TestUser.Mira);

        var library = await mira.GetFromJsonAsync<JsonElement>("/api/decks");

        library.GetProperty("connect").GetProperty("show").GetBoolean().ShouldBeTrue();
        library.GetProperty("connect").GetProperty("mcpUrl").GetString().ShouldBe(ADVERTISED);
        Factory.Services.GetRequiredService<IPublicUrls>().Mcp.ShouldBe($"{TestAppFactory.PUBLIC_URL}/mcp");
    }
}
