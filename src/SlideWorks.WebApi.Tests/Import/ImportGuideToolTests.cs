using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Import;

// import_guide {}: returns { guide } holding exactly the text of src/contracts/import-guide.md. The tests never assert the
// guide's wording, only that the tool returns the file.
[TestFixture]
[CancelAfter(60000)]
public class ImportGuideToolTests : ApiTestFixture
{
    [Test]
    public async Task ImportGuide_WhenCalled_ShouldReturnTheGuideFileText()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "import_guide", new { });

        result.GetProperty("guide").GetString().ShouldBe((await File.ReadAllTextAsync(GuidePath())).TrimStart('﻿'));
    }

    [Test]
    public async Task ImportGuide_WhenCalledOnTheWire_ShouldReturnAnObjectWithAGuideString()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "import_guide", "{}");

        var raw = result.GetRawText();
        result.GetProperty("structuredContent").ValueKind.ShouldBe(JsonValueKind.Object, raw);
        result.GetProperty("structuredContent").GetProperty("guide").GetString().ShouldNotBeNullOrEmpty(raw);
    }

    [Test]
    public async Task ImportGuide_WhenListed_ShouldBeReadOnly()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tool = message.GetProperty("result").GetProperty("tools").EnumerateArray().Single(t => t.GetProperty("name").GetString() == "import_guide");
        tool.GetProperty("annotations").GetProperty("readOnlyHint").GetBoolean().ShouldBeTrue(tool.GetRawText());
    }

    private static string GuidePath() => Path.Combine(Directory.GetParent(JsonShape.ScreensDirectory())!.FullName, "import-guide.md");
}
