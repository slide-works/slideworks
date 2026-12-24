using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Support;

// A caller of the local listener, over a real socket, as the sync tool is: no sign-in and no Origin. Paths are relative
// to /scim/v2, such as "Groups?startIndex=1".
//
// This file also compiles into the acceptance project, so it uses only what both test projects reference.
public sealed class ScimClient : IDisposable
{
    public const string MEDIA_TYPE = "application/scim+json";

    public ScimClient(int port, string host = "127.0.0.1")
        => Http = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { BaseAddress = new Uri($"http://{host}:{port}/scim/v2/") };

    // For a request the helpers below can't say, such as one with its own headers.
    public HttpClient Http { get; }

    public Task<HttpResponseMessage> GetAsync(string path) => Http.GetAsync(path);

    public Task<HttpResponseMessage> PostAsync(string path, object body) => Http.PostAsync(path, Body(body));

    public Task<HttpResponseMessage> PutAsync(string path, object body) => Http.PutAsync(path, Body(body));

    public Task<HttpResponseMessage> PatchAsync(string path, object body) => Http.PatchAsync(path, Body(body));

    public Task<HttpResponseMessage> DeleteAsync(string path) => Http.DeleteAsync(path);

    // The object as camelCase JSON, sent as application/scim+json.
    public static StringContent Body(object body)
        => new(JsonSerializer.Serialize(body, JsonSerializerOptions.Web), Encoding.UTF8, new MediaTypeHeaderValue(MEDIA_TYPE));

    public static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.Clone();
    }

    public void Dispose() => Http.Dispose();
}
