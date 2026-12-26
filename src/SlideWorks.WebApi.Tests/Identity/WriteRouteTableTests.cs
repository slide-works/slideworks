using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace SlideWorks.WebApi.Tests.Identity;

// CrossSiteWriteGuard covers every write under /api. A write endpoint anywhere else would dodge it, so every endpoint
// that accepts a method other than GET, HEAD, OPTIONS or TRACE must be under /api or named here with the reason it is
// safe without the guard. A new write outside /api fails this test instead of passing quietly.
[TestFixture]
public class WriteRouteTableTests : ApiTestFixture
{
    private static readonly string[] SAFE_METHODS = [HttpMethods.Get, HttpMethods.Head, HttpMethods.Options, HttpMethods.Trace];

    // Route-pattern prefixes outside /api that may take writes.
    private static readonly string[] ALLOWED_PREFIXES_OUTSIDE_API =
    [
        // Agents with bearer tokens; a cookie is never accepted there. /mcp itself is in the exact list, so /mcpx doesn't pass.
        "/mcp/",
        // OAuth form posts from agents, anonymous by design.
        "/oauth/",
    ];

    // Exact route patterns outside /api that may take writes. Nothing under /signin is here: sign-in starts with a GET
    // and its provider callback is handled inside UseAuthentication, so an unguarded write there would be a login-CSRF
    // hole.
    private static readonly string[] ALLOWED_EXACT_OUTSIDE_API =
    [
        // The MCP endpoint (see /mcp/ above).
        "/mcp",
        // The deck hub (MapHub maps the hub and its negotiate endpoint). JoinDeck decides who joins.
        "/hubs/deck",
        "/hubs/deck/negotiate",
        // The /hubs catch-all that answers 404, so unknown hubs don't get the SPA shell.
        "/hubs/{**path}",
        // The 404 fallback for an unknown first segment before /api (an unknown language, D28); it answers 404 to every method.
        "/{segment}/api/{**path}",
        // The 404 fallbacks for /scim on the public port: the SCIM endpoints are on the local listener only.
        "/scim",
        "/scim/{**path}",
    ];

    [Test]
    public void Endpoints_WhenTheyAcceptWrites_ShouldBeUnderApiOrAllowed()
    {
        var writesOutsideApi = Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(AcceptsWrites)
            .Select(endpoint => "/" + (endpoint.RoutePattern.RawText ?? "").TrimStart('/'))
            .Where(pattern => !IsApiPattern(pattern))
            .Where(pattern => !ALLOWED_PREFIXES_OUTSIDE_API.Any(allowed => pattern.StartsWith(allowed, StringComparison.OrdinalIgnoreCase)))
            .Where(pattern => !ALLOWED_EXACT_OUTSIDE_API.Contains(pattern, StringComparer.OrdinalIgnoreCase))
            .Distinct()
            .ToList();

        writesOutsideApi.ShouldBeEmpty();
    }

    // V4, V5: every poll write (the presenter's six actions and a guest's answer) is under /api, so the guard covers it, and
    // a guest's page on the join host passes it only with the join origin (JoinPollRoutesTests).
    [Test]
    public void Endpoints_WhenTheyArePollWrites_ShouldAllBeUnderApi()
    {
        var pollWrites = Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(AcceptsWrites)
            .Select(endpoint => "/" + (endpoint.RoutePattern.RawText ?? "").TrimStart('/'))
            .Where(pattern => pattern.Contains("/polls/", StringComparison.OrdinalIgnoreCase) || pattern.Contains("/poll/", StringComparison.OrdinalIgnoreCase))
            .Order(StringComparer.Ordinal)
            .ToList();

        pollWrites.ShouldBe(
        [
            "/api/decks/{id}/polls/{slide:int:min(1)}/answer",
            "/api/decks/{id}/polls/{slide:int:min(1)}/close",
            "/api/decks/{id}/polls/{slide:int:min(1)}/open",
            "/api/decks/{id}/polls/{slide:int:min(1)}/reveal",
            "/api/decks/{id}/polls/{slide:int:min(1)}/round",
            "/api/decks/{id}/polls/{slide:int:min(1)}/time",
            "/api/join/{code}/poll/answer",
            "/{lang:uiLanguage}/api/join/{code}/poll/answer",
        ]);
    }

    // Q4, Q6, Q7: every Q&A and reaction write (the presenter's seven actions and two settings routes, a guest's question,
    // votes and taps) is under /api (or /{lang}/api), so the guard covers it.
    [Test]
    public void Endpoints_WhenTheyAreQaWrites_ShouldAllBeUnderApi()
    {
        var qaWrites = Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(AcceptsWrites)
            .Select(endpoint => "/" + (endpoint.RoutePattern.RawText ?? "").TrimStart('/'))
            .Where(pattern => pattern.Contains("/qa", StringComparison.OrdinalIgnoreCase)
                || pattern.Contains("/questions", StringComparison.OrdinalIgnoreCase)
                || pattern.Contains("/reactions", StringComparison.OrdinalIgnoreCase))
            .Order(StringComparer.Ordinal)
            .ToList();

        qaWrites.ShouldBe(
        [
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/answer",
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/approve",
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/hide",
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/reopen",
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/restore",
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/show",
            "/api/decks/{id}/qa/questions/{number:int:min(1)}/unshow",
            "/api/decks/{id}/qa/settings",
            "/api/decks/{id}/qa/slides/{slide:int:min(1)}",
            "/api/join/{code}/questions",
            "/api/join/{code}/questions/votes",
            "/api/join/{code}/questions/{number:int}",
            "/api/join/{code}/reactions",
            "/{lang:uiLanguage}/api/join/{code}/questions",
            "/{lang:uiLanguage}/api/join/{code}/questions/votes",
        ]);
    }

    // /api/..., or /{lang:uiLanguage}/api/... (D28): CrossSiteWriteGuard treats both as API paths (ApiPaths).
    private static bool IsApiPattern(string pattern)
    {
        const string Prefixed = "/{lang:uiLanguage}";
        var path = pattern.StartsWith(Prefixed, StringComparison.OrdinalIgnoreCase) ? pattern[Prefixed.Length..] : pattern;
        return path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) || path.Equals("/api", StringComparison.OrdinalIgnoreCase);
    }

    // No method metadata means the endpoint takes any method, writes included.
    private static bool AcceptsWrites(Endpoint endpoint)
    {
        var methods = endpoint.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods;
        return methods == null || methods.Count == 0 || methods.Any(method => !SAFE_METHODS.Contains(method, StringComparer.OrdinalIgnoreCase));
    }
}
