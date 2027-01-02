using System.Net;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The three one-time file addresses (SW-569 C4, C11) in the app's own log, with ASP.NET's request lines turned on.
[TestFixture]
public class FileAddressLogTests : GuestFilesFixture
{
    private readonly string _sink = Guid.NewGuid().ToString("N");

    protected override Dictionary<string, string?> ExtraConfig
        => new(CapturedSink.Config(_sink)) { ["Serilog:MinimumLevel:Override:Microsoft.AspNetCore"] = "Information" };

    [Test]
    public async Task Link_WhenItsRequestIsLogged_ShouldNotShowTheToken()
    {
        var (deck, code) = await GoLiveAsync();
        var file = await GivenFileAsync(deck);
        using var phone = NewPhone();
        await JoinAsync(phone, code);
        var link = await phone.LinkUrlAsync(code, file);
        var earlier = CapturedSink.Lines(_sink).Count;

        (await phone.TextAsync(link)).ShouldBe("0123456789");
        (await phone.TextAsync("/th" + link)).ShouldBe("0123456789");

        ShouldBeRedacted(earlier, link, "/api/join/downloads/", "/th/api/join/downloads/");
    }

    [Test]
    public async Task Upload_WhenItsRequestIsLogged_ShouldNotShowTheToken()
    {
        var (deck, _) = await GoLiveAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "sheet.txt" });
        var earlier = CapturedSink.Lines(_sink).Count;

        using var response = await DeckFileAgent.PutAsync(Factory, started, "twelve bytes");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ShouldBeRedacted(earlier, started.Text("upload_url"), "/api/deck-files/uploads/");
    }

    [Test]
    public async Task Download_WhenItsRequestIsLogged_ShouldNotShowTheToken()
    {
        var (deck, _) = await GoLiveAsync();
        await GivenFileAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var listed = (await SlideCalls.OkAsync(agent, "list_deck_files", new { deck })).GetProperty("files")[0];
        var earlier = CapturedSink.Lines(_sink).Count;

        using var response = await DeckFileAgent.GetAsync(Factory, listed);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ShouldBeRedacted(earlier, listed.Text("download_url"), "/api/deck-files/downloads/");
    }

    // Since the earlier line: each path was logged with {token} in place of the address's token, and no line holds it.
    private void ShouldBeRedacted(int earlier, string address, params string[] paths)
    {
        var token = address[(address.LastIndexOf('/') + 1)..];
        token.ShouldNotBeEmpty();
        var lines = CapturedSink.Lines(_sink).Skip(earlier).ToList();
        foreach (var path in paths)
        {
            lines.ShouldContain(line => line.Contains($"RequestPath=\"{path}{{token}}\""));
        }
        lines.Where(line => line.Contains(token)).ShouldBeEmpty();
    }
}
