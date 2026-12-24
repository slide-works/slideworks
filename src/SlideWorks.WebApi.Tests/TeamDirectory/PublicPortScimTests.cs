using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// The public port, on a real socket, with a page shell to fall back to: /scim must be a 404 there, not the shell (C2).
[TestFixture(true)]
[TestFixture(false)]
public class PublicPortScimTests(bool withDirectory)
{
    private const string SHELL = "the page shell";
    private const string JOIN_HOST = "join.example.test";

    private readonly string _dbPath = TestAppFactory.NewDatabasePath();
    private DirectoryInfo _content = null!;
    private WebApplicationFactory<ApiMarker> _factory = null!;
    private HttpClient _client = null!;

    [OneTimeSetUp]
    public void StartOnARealPort()
    {
        _content = Directory.CreateTempSubdirectory("slide-works-scim-");
        File.WriteAllText(Path.Combine(_content.CreateSubdirectory("wwwroot").FullName, "index.html"), SHELL);
        var config = new Dictionary<string, string?>(withDirectory ? DirectoryOn.Config() : new Dictionary<string, string?>())
        {
            ["SLIDEWORKS_JOIN_URL"] = $"http://{JOIN_HOST}",
        };
        var port = DirectoryOn.FreePort();
        _factory = TestAppFactory.Create(_dbPath, new(TimeProvider.System.GetUtcNow()), config, contentRoot: _content.FullName);
        _factory.UseKestrel(options => options.Listen(IPAddress.Loopback, port));
        _factory.StartServer();
        _client = new HttpClient(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false })
        {
            BaseAddress = new Uri($"http://127.0.0.1:{port}"),
        };
    }

    [OneTimeTearDown]
    public void Stop()
    {
        _client.Dispose();
        _factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
        _content.Delete(recursive: true);
    }

    [Test]
    public async Task PublicPort_WhenAskedForScim_ShouldBeNotFound(
        [Values("GET", "POST", "PUT", "PATCH", "DELETE")] string method,
        [Values("/scim", "/scim/v2/Groups", "/SCIM/v2/Users/a/b/c.json")] string path,
        [Values] bool signedIn)
    {
        using var shell = await _client.GetAsync("/anything-else");
        (await shell.Content.ReadAsStringAsync()).ShouldBe(SHELL);
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (signedIn)
        {
            request.Headers.Add(TestAuthScheme.HEADER, TestUser.Ada.Email);
        }

        using var response = await _client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task PublicPort_WhenAskedForScimOnTheJoinHost_ShouldBeNotFound()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/scim/v2/Groups");
        request.Headers.Host = JOIN_HOST;

        using var response = await _client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
