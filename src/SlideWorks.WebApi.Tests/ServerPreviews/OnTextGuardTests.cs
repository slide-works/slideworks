using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

[TestFixture]
[CancelAfter(60000)]
public class OnTextGuardTests : PreviewsOnFixture
{
    [Test]
    public async Task ToolsList_WhenOn_ShouldNeverMentionABrowserInstall()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tools = message.GetProperty("result").GetProperty("tools").EnumerateArray().ToList();
        var instructions = agent.Client.ServerInstructions;
        tools.Count.ShouldBe(ExpectedTools.Names.Count());
        instructions.ShouldNotBeNullOrEmpty();
        foreach (var tool in tools)
        {
            // Re-serialised without escaping, so an apostrophe in the allowed words reads as one.
            BrowserWords.ShouldNotAppearIn(JsonSerializer.Serialize(tool, READABLE));
        }
        BrowserWords.ShouldNotAppearIn(instructions);
    }

    [TestCase("Run npx playwright.")]
    [TestCase("Install a browser.")]
    [TestCase("Run NPX to draw it.")]
    [TestCase("First (npm) then open it.")]
    [TestCase("Draw it on YOUR OWN computer.")]
    [TestCase("Don't install a browser, run node preview.")]
    public void ShouldNotAppearIn_WhenTheTextSendsForABrowser_ShouldFail(string text)
    {
        Should.Throw<ShouldAssertException>(() => BrowserWords.ShouldNotAppearIn(text));
    }

    [Test]
    public void ShouldNotAppearIn_WhenTheTextOnlySaysNotToInstall_ShouldPass()
    {
        Should.NotThrow(() => BrowserWords.ShouldNotAppearIn("Tell the person, and don't install a browser."));
    }

    [TestCase("The deck is at /d/aNPx9.")]
    [TestCase("The deck is at /d/x-npm-y.")]
    public void ShouldNotAppearIn_WhenACommandIsOnlyPartOfAnId_ShouldPass(string text)
    {
        Should.NotThrow(() => BrowserWords.ShouldNotAppearIn(text));
    }

    private static readonly JsonSerializerOptions READABLE = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
}
