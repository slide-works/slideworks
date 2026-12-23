using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Images;

// image_guide {} (C7): returns { guide } holding exactly the text of src/contracts/image-guide.md. The tests don't pin the
// wording, only that what the guide names exists.
[TestFixture]
[CancelAfter(60000)]
public partial class ImageGuideToolTests : ApiTestFixture
{
    [Test]
    public async Task ImageGuide_WhenCalled_ShouldReturnTheGuide()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "image_guide", new { });

        result.GetProperty("guide").GetString().ShouldBe(await GuideAsync());
    }

    [Test]
    public async Task ImageGuide_WhenCalledOnTheWire_ShouldReturnAnObjectWithAGuideString()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "image_guide", "{}");

        var raw = result.GetRawText();
        result.GetProperty("structuredContent").ValueKind.ShouldBe(JsonValueKind.Object, raw);
        result.GetProperty("structuredContent").GetProperty("guide").GetString().ShouldNotBeNullOrEmpty(raw);
    }

    [Test]
    public async Task ImageGuide_WhenListed_ShouldBeReadOnly()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tool = message.GetProperty("result").GetProperty("tools").EnumerateArray().Single(t => t.GetProperty("name").GetString() == "image_guide");
        tool.GetProperty("annotations").GetProperty("readOnlyHint").GetBoolean().ShouldBeTrue(tool.GetRawText());
    }

    [Test]
    public async Task ImageGuide_WhenItNamesATool_ShouldBeAToolThatExists()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var tools = (await agent.Client.ListToolsAsync()).Select(t => t.Name).ToList();

        var named = ToolName().Matches(await GuideAsync()).Select(m => m.Groups[1].Value).Distinct().ToList();

        named.ShouldContain("upload_images");
        named.ShouldBeSubsetOf(tools);
    }

    [Test]
    public async Task ImageGuide_WhenItNamesALayout_ShouldBeALayoutThatExists()
    {
        var file = JsonDocument.Parse(await File.ReadAllTextAsync(ContractPath("layout-names.json")));
        var layouts = file.RootElement.GetProperty("layouts").EnumerateArray().Select(l => l.GetString()!).ToList();

        var named = LayoutName().Matches(await GuideAsync()).Select(m => m.Groups["name"].Value).Distinct().ToList();

        named.ShouldContain("chart");
        named.ShouldContain("bars");
        named.ShouldContain("image");
        named.ShouldContain("two-column");
        named.ShouldBeSubsetOf(layouts);
    }

    [Test]
    public async Task ImageGuide_WhenItPinsPlaywright_ShouldMatchThePreviewInstructions()
    {
        var versions = PlaywrightVersion().Matches(await GuideAsync()).Select(m => m.Groups[1].Value).Distinct();

        versions.ShouldBe([PreviewInstructions.PLAYWRIGHT_VERSION]);
    }

    [TestCase("upload_image")]
    [TestCase("upload_images")]
    public async Task ImageGuide_WhenAnUploadToolIsDescribed_ShouldBePointedAt(string name)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var tool = (await agent.Client.ListToolsAsync()).Single(t => t.Name == name);

        tool.Description.ShouldContain("call image_guide first");
    }

    [GeneratedRegex("`([a-z]+(?:_[a-z]+)+)`")]
    private static partial Regex ToolName();

    // The guide names a layout as "`x` layout", or as "of `x`" after the name of its slot.
    [GeneratedRegex("`(?<name>[a-z-]+)` layout|of `(?<name>[a-z-]+)`")]
    private static partial Regex LayoutName();

    [GeneratedRegex(@"playwright@([0-9.]+)")]
    private static partial Regex PlaywrightVersion();

    private static Task<string> GuideAsync() => File.ReadAllTextAsync(ContractPath("image-guide.md"));

    private static string ContractPath(string file) => Path.Combine(Directory.GetParent(JsonShape.ScreensDirectory())!.FullName, file);
}
