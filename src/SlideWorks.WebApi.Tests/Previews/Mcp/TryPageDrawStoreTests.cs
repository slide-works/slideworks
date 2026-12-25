using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Mcp;

// try_page with server previews on against the real preview store: the address it hands out takes the image, and the
// preview page it links to holds what was drawn.
[TestFixture]
[CancelAfter(60000)]
public class TryPageDrawStoreTests : PreviewsOnFixture
{
    private readonly FakeServerDraws _draws = new();

    protected override Action<IServiceCollection>? ConfigureTestServices
    {
        get
        {
            var queue = base.ConfigureTestServices;
            return services =>
            {
                queue!(services);
                services.AddSingleton<IServerDraws>(_draws);
            };
        }
    }

    [Test]
    public async Task Call_WhenTheImageIsSentToTheAddressAndTheCallRepeated_ShouldKeepTheDrawnSlides()
    {
        const string Arguments =
            """{"text":"Two slides.","title":"Release numbers","slides":[{"layout":"image","slots":{"headline":"Numbers","image":{"image":"chart one.png","alt":"A chart"}}},"words"]}""";
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var steps = await CallAsync(agent, """{"text":"Two slides."}""");
        var address = steps.GetProperty("upload_url").GetString()!;

        var first = await CallAsync(agent, Arguments);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var image = new ByteArrayContent(FakeRenderEngine.PNG.ToArray());
        using var sent = await anonymous.PutAsync($"{new Uri(address).PathAndQuery}/{Uri.EscapeDataString("chart one.png")}", image);
        var second = await CallAsync(agent, Arguments);
        var third = await CallAsync(agent, Arguments);

        first.GetProperty("pictures").GetArrayLength().ShouldBe(0);
        first.GetProperty("refused")[0].GetProperty("error").GetString()!.ShouldStartWith("Slide 1: chart one.png wasn't uploaded.");
        sent.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        second.GetProperty("pictures").EnumerateArray().Select(n => n.GetInt32()).ShouldBe([1]);
        third.GetProperty("pictures").EnumerateArray().Select(n => n.GetInt32()).ShouldBe([1]);
        _draws.Calls.Count.ShouldBe(1);
        var page = third.GetProperty("url").GetString()!;
        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/previews/{page[(page.LastIndexOf('/') + 1)..]}");
        view.GetProperty("state").GetString().ShouldBe("done");
        view.GetProperty("slides").EnumerateArray().Select(s => (s.GetProperty("name").GetString(), s.GetProperty("state").GetString()))
            .ShouldBe([("Numbers", "drawn"), ("Slide 2", "refused")]);
    }

    private async Task<JsonElement> CallAsync(McpTestClient agent, string arguments)
    {
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "try_page", arguments);
        return result.GetProperty("structuredContent");
    }
}
