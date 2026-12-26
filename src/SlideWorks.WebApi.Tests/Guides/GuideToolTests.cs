using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Guides;

// chart_guide {} and data_guide {}: each returns { guide } holding exactly the text of its file in src/contracts. The tests
// don't pin the wording, only that what the guides name exists.
[TestFixture]
[CancelAfter(60000)]
public partial class GuideToolTests : ApiTestFixture
{
    [Test]
    public async Task ChartGuide_WhenCalled_ShouldReturnTheGuideFileText()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "chart_guide", new { });

        result.GetProperty("guide").GetString().ShouldBe(await GuideAsync("chart-guide.md"));
    }

    [Test]
    public async Task DataGuide_WhenCalled_ShouldReturnTheGuideFileText()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "data_guide", new { });

        result.GetProperty("guide").GetString().ShouldBe(await GuideAsync("data-guide.md"));
    }

    [Test]
    public async Task ChartGuide_WhenListed_ShouldBeReadOnly()
    {
        var tool = await ListedToolAsync("chart_guide");

        tool.GetProperty("annotations").GetProperty("readOnlyHint").GetBoolean().ShouldBeTrue(tool.GetRawText());
    }

    [Test]
    public async Task DataGuide_WhenListed_ShouldBeReadOnly()
    {
        var tool = await ListedToolAsync("data_guide");

        tool.GetProperty("annotations").GetProperty("readOnlyHint").GetBoolean().ShouldBeTrue(tool.GetRawText());
    }

    [TestCase("chart-guide.md", "data_guide", "image_guide")]
    [TestCase("data-guide.md", "chart_guide")]
    public async Task Guides_WhenTheyNameATool_ShouldBeAToolThatExists(string file, params string[] expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var tools = (await agent.Client.ListToolsAsync()).Select(t => t.Name).ToList();

        var named = ToolName().Matches(await GuideAsync(file)).Select(m => m.Groups[1].Value).Distinct().ToList();

        expected.ShouldBeSubsetOf(named);
        named.ShouldBeSubsetOf(tools);
    }

    [Test]
    public async Task ChartGuide_WhenItNamesALayoutOrPicture_ShouldBeOneThatExists()
    {
        var file = JsonDocument.Parse(await GuideAsync("layout-names.json"));
        var layouts = file.RootElement.GetProperty("layouts").EnumerateArray().Select(l => l.GetString()!).ToList();
        var guide = await GuideAsync("chart-guide.md");

        var namedLayouts = LayoutName().Matches(guide).Select(m => m.Groups[1].Value).Distinct().ToList();
        var namedPictures = PictureNames().Matches(guide).SelectMany(m => m.Groups["name"].Captures).Select(c => c.Value).Distinct().ToList();

        new[] { "chart", "bars", "two-column", "big-number", "table" }.ShouldBeSubsetOf(namedLayouts);
        new[] { "line", "small-multiples", "before-after", "slope", "stacked", "waterfall", "heatmap", "scatter", "box-plot", "confidence-interval" }.ShouldBeSubsetOf(namedPictures);
        namedLayouts.ShouldBeSubsetOf(layouts);
        namedPictures.ShouldBeSubsetOf(PictureKinds.Names);
    }

    private async Task<JsonElement> ListedToolAsync(string name)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        return message.GetProperty("result").GetProperty("tools").EnumerateArray().Single(t => t.GetProperty("name").GetString() == name).Clone();
    }

    [GeneratedRegex("`([a-z]+(?:_[a-z]+)+)`")]
    private static partial Regex ToolName();

    // The guide names a layout as "`x` layout".
    [GeneratedRegex("`([a-z-]+)` layout")]
    private static partial Regex LayoutName();

    // The guide names a picture as "picture `x`", "pictures `x`, `y`" or "`x` picture(s)".
    [GeneratedRegex("pictures? `(?<name>[a-z-]+)`(?:, `(?<name>[a-z-]+)`)*|`(?<name>[a-z-]+)` picture")]
    private static partial Regex PictureNames();

    private static Task<string> GuideAsync(string file) => File.ReadAllTextAsync(Path.Combine(Directory.GetParent(JsonShape.ScreensDirectory())!.FullName, file));
}
