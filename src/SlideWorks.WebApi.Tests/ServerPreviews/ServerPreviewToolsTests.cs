using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

[TestFixture]
[CancelAfter(60000)]
public class ServerPreviewToolsTests : PreviewsOnFixture
{
    private const string LIST = """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""";

    [Test]
    public async Task ToolsList_WhenOn_ShouldHoldTheSameNames()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var tools = await ListAsync(agent);

        tools.Select(Name).Order(StringComparer.Ordinal).ShouldBe(ExpectedTools.Names);
    }

    [Test]
    public async Task ToolsList_WhenOn_ShouldAddSlidesAndPictureArguments()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var tools = (await ListAsync(agent)).ToDictionary(Name);

        Arguments(tools["try_page"]).ShouldBe(["page", "text", "template", "title", "slides"]);
        Arguments(tools["image_guide"]).ShouldBe(["kind", "deck", "template", "picture"]);
        Arguments(tools["preview_deck"]).ShouldBe(["deck", "slides", "language"]);
        ReadOnly(tools["try_page"]).ShouldBeFalse();
        ReadOnly(tools["image_guide"]).ShouldBeFalse();
        ReadOnly(tools["preview_deck"]).ShouldBeTrue();
        tools["try_page"].GetProperty("inputSchema").GetProperty("additionalProperties").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task ToolsList_WhenManyCallsAtOnce_ShouldListEachToolOnce()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var lists = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => ListAsync(agent)));

        foreach (var tools in lists)
        {
            tools.Select(Name).Order(StringComparer.Ordinal).ShouldBe(ExpectedTools.Names);
            Arguments(tools.Single(t => Name(t) == "try_page")).ShouldContain("slides");
        }
    }

    [TestCase("try_page", """{"text":"Three slides.","title":"Release numbers","slides":[{"layout":"quote","slots":{}}]}""")]
    [TestCase("image_guide", """{"kind":"line","picture":{"kind":"line","data":{}}}""")]
    [TestCase("preview_deck", """{"deck":"none","slides":[1]}""")]
    public async Task ToolCall_WhenOn_ShouldAnswerThatItIsNotBuilt(string tool, string arguments)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, arguments);

        result.GetProperty("isError").GetBoolean().ShouldBeTrue(result.GetRawText());
        McpWire.TextOf(result).ShouldBe("Not built yet");
    }

    private async Task<List<JsonElement>> ListAsync(McpTestClient agent)
    {
        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, LIST);
        return message.GetProperty("result").GetProperty("tools").EnumerateArray().ToList();
    }

    private static string Name(JsonElement tool) => tool.GetProperty("name").GetString()!;

    private static List<string> Arguments(JsonElement tool)
        => tool.GetProperty("inputSchema").GetProperty("properties").EnumerateObject().Select(p => p.Name).ToList();

    private static bool ReadOnly(JsonElement tool) => tool.GetProperty("annotations").GetProperty("readOnlyHint").GetBoolean();
}
