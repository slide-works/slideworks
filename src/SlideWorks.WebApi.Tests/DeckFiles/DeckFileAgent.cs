using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The one-time addresses as an agent's curl meets them: no cookie, no token but the one in the path.
public static class DeckFileAgent
{
    public static Task<JsonElement> StartAsync(McpTestClient agent, object args) => SlideCalls.OkAsync(agent, "upload_deck_file", args);

    public static Task<HttpResponseMessage> PutAsync(WebApplicationFactory<ApiMarker> factory, JsonElement started, string content)
        => PutAsync(factory, started, new StringContent(content));

    public static async Task<HttpResponseMessage> PutAsync(WebApplicationFactory<ApiMarker> factory, JsonElement started, HttpContent content)
    {
        // The default client follows redirects, and so reads the whole body before it sends any of it.
        using var anonymous = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        return await anonymous.PutAsync(PathOf(started, "upload_url"), content);
    }

    public static async Task<HttpResponseMessage> GetAsync(WebApplicationFactory<ApiMarker> factory, JsonElement listed)
    {
        using var anonymous = factory.CreateClient();
        return await anonymous.GetAsync(PathOf(listed, "download_url"));
    }

    // The id of the file, once its bytes are in.
    public static async Task<string> UploadAsync(WebApplicationFactory<ApiMarker> factory, McpTestClient agent, object args, string content)
    {
        var started = await StartAsync(agent, args);
        using var response = await PutAsync(factory, started, content);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return started.GetProperty("file").GetString()!;
    }

    private static string PathOf(JsonElement element, string member) => new Uri(element.GetProperty(member).GetString()!).PathAndQuery;
}
