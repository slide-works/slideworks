using System.Net;
using System.Net.Http.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// Every backups route is an admin's only.
[TestFixture]
public class AdminBackupsAccessTests : AdminBackupsFixture
{
    private static readonly (HttpMethod Method, string Path)[] ROUTES =
    [
        (HttpMethod.Get, ""),
        (HttpMethod.Put, ""),
        (HttpMethod.Post, "/test"),
        (HttpMethod.Post, "/schedule"),
        (HttpMethod.Post, "/run"),
    ];

    [Test]
    public async Task Routes_WhenNotAnAdmin_ShouldBeRefused()
    {
        var people = new (TestUser Who, HttpStatusCode Status)[]
        {
            (TestUser.Anonymous, HttpStatusCode.Unauthorized),
            (TestUser.NewPending(), HttpStatusCode.Forbidden),
            (TestUser.Sam, HttpStatusCode.Forbidden),
        };

        foreach (var (who, status) in people)
        {
            var client = ClientFor(who);
            foreach (var (method, path) in ROUTES)
            {
                using var request = new HttpRequestMessage(method, ROUTE + path)
                {
                    Content = method == HttpMethod.Get ? null : JsonContent.Create(new { }),
                };

                using var response = await client.SendAsync(request);

                response.StatusCode.ShouldBe(status, $"{who}: {method} {ROUTE}{path}");
            }
        }
    }
}
