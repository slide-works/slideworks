using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// SW-943 K9: the admin translations routes exist and are for admins only. Bodies and shapes are asserted against the
// real services by their own tests, so nothing here depends on what the stubs answer.
[TestFixture]
public class AdminTranslationsRouteTests : ApiTestFixture
{
    private const string BASE = "/api/admin/translations";

    // Every K9 route with a body it would accept, so a refusal can only come from authorization.
    private static readonly IReadOnlyList<(HttpMethod Method, string Path, object? Body)> ROUTES =
    [
        (HttpMethod.Get, BASE, null),
        (HttpMethod.Put, BASE + "/default", new { modelId = "hy-mt2-1.8b" }),
        (HttpMethod.Put, BASE + "/debug", new { on = true }),
        (HttpMethod.Post, BASE + "/pairs", new { a = "th", b = "en", modelId = "hy-mt2-1.8b" }),
        (HttpMethod.Put, BASE + "/pairs/th/en", new { modelId = "hy-mt2-1.8b" }),
        (HttpMethod.Delete, BASE + "/pairs/th/en", null),
        (HttpMethod.Post, BASE + "/try", new { text = "Hello", from = "en", to = "th" }),
    ];

    [Test]
    public async Task Routes_WhenNotAdmin_ShouldReturn403AdminsOnly()
    {
        using var sam = ClientFor(TestUser.Sam);

        var refusals = await RefusalsAsync(sam);

        refusals.ShouldAllBe(refusal => refusal.Status == HttpStatusCode.Forbidden && refusal.Error == "Admins only");
        refusals.Count.ShouldBe(ROUTES.Count);
    }

    [Test]
    public async Task Routes_WhenPending_ShouldReturn403PendingApproval()
    {
        using var pending = ClientFor(TestUser.NewPending());

        var refusals = await RefusalsAsync(pending);

        refusals.ShouldAllBe(refusal => refusal.Status == HttpStatusCode.Forbidden && refusal.Error == "pending_approval");
        refusals.Count.ShouldBe(ROUTES.Count);
    }

    // The view's service mounts for an admin. What it answers is the view tests' to assert.
    [Test]
    public async Task Get_WhenAdmin_ShouldReturn200()
    {
        using var ada = ClientFor(TestUser.Ada);

        var response = await ada.GetAsync(BASE);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    // Read from the route table, not over HTTP, so a real service's 404 ("That pair has no row.") can't look like a
    // missing route.
    [Test]
    public void Routes_WhenListed_ShouldExistInRouteTable()
    {
        var routes = Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Select(endpoint => (Pattern: "/" + (endpoint.RoutePattern.RawText ?? "").TrimStart('/'), Methods: endpoint.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods ?? []))
            .Where(route => route.Pattern.StartsWith(BASE, StringComparison.OrdinalIgnoreCase))
            .SelectMany(route => route.Methods.Select(method => $"{method} {route.Pattern}"))
            .Order(StringComparer.Ordinal)
            .ToList();

        routes.ShouldBe(
        [
            "DELETE /api/admin/translations/models/{id}",
            "DELETE /api/admin/translations/pairs/{a}/{b}",
            "GET /api/admin/translations",
            "POST /api/admin/translations/models",
            "POST /api/admin/translations/pairs",
            "POST /api/admin/translations/try",
            "PUT /api/admin/translations/debug",
            "PUT /api/admin/translations/default",
            "PUT /api/admin/translations/pairs/{a}/{b}",
        ]);
    }

    private static async Task<IReadOnlyList<(string Route, HttpStatusCode Status, string? Error)>> RefusalsAsync(HttpClient client)
    {
        var refusals = new List<(string Route, HttpStatusCode Status, string? Error)>();
        foreach (var (method, path, body) in ROUTES)
        {
            using var request = new HttpRequestMessage(method, path) { Content = body is null ? null : JsonContent.Create(body) };
            using var response = await client.SendAsync(request);
            var error = response.StatusCode == HttpStatusCode.Forbidden ? (await response.Content.ReadFromJsonAsync<ErrorDto>())?.Error : null;
            refusals.Add(($"{method} {path}", response.StatusCode, error));
        }
        return refusals;
    }
}
