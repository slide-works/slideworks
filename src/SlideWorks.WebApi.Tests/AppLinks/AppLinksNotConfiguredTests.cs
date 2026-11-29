using System.Net;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.AppLinks;

// With neither setting set, both files are 404, on both hosts.
[TestFixture]
public class AppLinksNotConfiguredTests : ApiTestFixture
{
    private const string JOIN = "http://join.example";

    protected override Dictionary<string, string?> ExtraConfig => new() { ["SLIDEWORKS_JOIN_URL"] = JOIN };

    [TestCase("", "apple-app-site-association")]
    [TestCase("", "assetlinks.json")]
    [TestCase(JOIN, "apple-app-site-association")]
    [TestCase(JOIN, "assetlinks.json")]
    public async Task AppLinks_WhenNotConfigured_ShouldReturn404(string host, string file)
    {
        using var client = ClientFor(TestUser.Anonymous);

        var response = await client.GetAsync($"{host}/.well-known/{file}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
