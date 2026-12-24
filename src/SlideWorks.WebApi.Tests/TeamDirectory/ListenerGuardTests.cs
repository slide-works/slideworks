using System.Net;
using System.Net.Http.Headers;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// What the local listener refuses (C2). The endpoint modules answer nothing at "Nothing", so a request that gets past
// the guards is a 404.
[TestFixture]
public class ListenerGuardTests : ApiTestFixture
{
    private const int LIMIT = 8 * 1024 * 1024;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    private int Port => Factory.Services.GetRequiredService<DirectorySettings>().Port!.Value;

    [TestCase("127.0.0.1.example.com")]
    [TestCase("example.com")]
    [TestCase("localhost.example.com")]
    [TestCase("10.0.0.1")]
    public async Task Request_WhenTheHostIsForeign_ShouldBeForbidden(string host)
    {
        using var scim = new ScimClient(Port);
        using var request = new HttpRequestMessage(HttpMethod.Get, "Nothing");
        request.Headers.Host = $"{host}:{Port}";

        using var response = await scim.Http.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ScimClient.ReadAsync(response)).GetProperty("status").GetString().ShouldBe("403");
    }

    [TestCase("http://127.0.0.1")]
    [TestCase("http://localhost")]
    [TestCase("null")]
    public async Task Request_WhenItHasAnOrigin_ShouldBeForbidden(string origin)
    {
        using var scim = new ScimClient(Port);
        using var request = new HttpRequestMessage(HttpMethod.Get, "Nothing");
        request.Headers.Add("Origin", origin);

        using var response = await scim.Http.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [TestCase("Sec-Fetch-Mode", "navigate")]
    [TestCase("Sec-Fetch-Dest", "image")]
    [TestCase("sec-fetch-site", "cross-site")]
    public async Task Request_WhenABrowserDrawsIt_ShouldBeForbidden(string header, string value)
    {
        using var scim = new ScimClient(Port);
        using var request = new HttpRequestMessage(HttpMethod.Get, "Nothing");
        request.Headers.Add(header, value);

        using var response = await scim.Http.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ScimClient.ReadAsync(response)).GetProperty("detail").GetString().ShouldBe("This endpoint doesn't answer web pages.");
    }

    [Test]
    public async Task Request_WhenItIsAPlainGet_ShouldAnswer()
    {
        using var scim = new ScimClient(Port);

        using var response = await scim.GetAsync("Groups");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [TestCase("POST", "text/plain")]
    [TestCase("PUT", "application/x-www-form-urlencoded")]
    [TestCase("PATCH", "multipart/form-data")]
    [TestCase("DELETE", "text/plain")]
    [TestCase("POST", null)]
    public async Task Write_WhenItIsNotJson_ShouldBeUnsupported(string method, string? mediaType)
    {
        using var scim = new ScimClient(Port);
        using var request = new HttpRequestMessage(new HttpMethod(method), "Nothing") { Content = new ByteArrayContent("{}"u8.ToArray()) };
        request.Content.Headers.ContentType = mediaType is null ? null : new MediaTypeHeaderValue(mediaType);

        using var response = await scim.Http.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.UnsupportedMediaType);
        (await ScimClient.ReadAsync(response)).GetProperty("status").GetString().ShouldBe("415");
    }

    [TestCase("application/scim+json")]
    [TestCase("application/json")]
    [TestCase("Application/SCIM+JSON; charset=utf-8")]
    public async Task Write_WhenItIsJson_ShouldGetThrough(string contentType)
    {
        using var scim = new ScimClient(Port);
        var content = new ByteArrayContent("{}"u8.ToArray());
        content.Headers.TryAddWithoutValidation("Content-Type", contentType);

        using var response = await scim.Http.PostAsync("Nothing", content);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // As the sync tool sends it: no body and no Content-Type.
    [Test]
    public async Task Delete_WhenItHasNoBody_ShouldGetThrough()
    {
        using var scim = new ScimClient(Port);

        using var response = await scim.DeleteAsync("Nothing");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(LIMIT, false, HttpStatusCode.NotFound)]
    [TestCase(LIMIT + 1, false, HttpStatusCode.RequestEntityTooLarge)]
    [TestCase(LIMIT / 2, true, HttpStatusCode.NotFound)]
    [TestCase(LIMIT + 1, true, HttpStatusCode.RequestEntityTooLarge)]
    public async Task Body_WhenItIsOver8Mb_ShouldBeTooLarge(int bytes, bool chunked, HttpStatusCode expected)
    {
        using var scim = new ScimClient(Port);
        using var request = new HttpRequestMessage(HttpMethod.Post, "Nothing")
        {
            Content = new StringContent(new string(' ', bytes), Encoding.UTF8, ScimClient.MEDIA_TYPE),
        };
        request.Headers.TransferEncodingChunked = chunked;
        // The server answers from the length alone, before the client sends the body it would refuse.
        request.Headers.ExpectContinue = !chunked;

        using var response = await scim.Http.SendAsync(request);

        response.StatusCode.ShouldBe(expected);
    }
}
