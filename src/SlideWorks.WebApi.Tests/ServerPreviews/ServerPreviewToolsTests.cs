using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;
using Previews = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

[TestFixture]
[CancelAfter(60000)]
public class ServerPreviewToolsTests : PreviewsOnFixture
{
    private const string STAND_IN = "The attributed tool.";

    private static readonly string[] REPLACED = ["try_page", "image_guide", "preview_deck"];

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

    // Connecting already makes the host's own tools, so the first use is raced on instances nothing has used.
    [Test]
    public void Apply_WhenManyThreadsUseItFirst_ShouldGiveThemAllTheSameTools()
    {
        const int Threads = 8;
        var previews = Factory.Services.GetRequiredService<Previews>();
        for (var round = 0; round < 10; round++)
        {
            var subject = new ServerPreviewTools(previews, Factory.Services);
            var collections = Enumerable.Range(0, Threads).Select(_ => Attributed()).ToList();
            using var start = new Barrier(Threads);
            var threads = collections.Select(tools => new Thread(() =>
            {
                start.SignalAndWait(Gate.DefaultLimit);
                subject.Apply(tools);
            })).ToList();

            threads.ForEach(thread => thread.Start());
            threads.ForEach(thread => thread.Join(Gate.DefaultLimit).ShouldBeTrue());

            foreach (var name in REPLACED)
            {
                var held = collections.Select(tools => tools[name]).Distinct().ToList();
                held.Count.ShouldBe(1, $"{name} in round {round}");
                held[0].ProtocolTool.Description.ShouldNotBe(STAND_IN);
            }
        }
    }

    // A collection as the attributed tools leave it: one stand-in under each name that gets replaced.
    private static McpServerPrimitiveCollection<McpServerTool> Attributed()
    {
        var tools = new McpServerPrimitiveCollection<McpServerTool>();
        foreach (var name in REPLACED)
        {
            tools.Add(McpServerTool.Create(() => "", new McpServerToolCreateOptions { Name = name, Description = STAND_IN }));
        }
        return tools;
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
