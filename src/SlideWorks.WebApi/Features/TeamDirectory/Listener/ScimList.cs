using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// The ListResponse of RFC 7644 section 3.4.2. TotalResults counts everything that matches, not the page, and is on
// every page.
public sealed record ScimList<T>(
    IReadOnlyList<string> Schemas,
    int TotalResults,
    int StartIndex,
    int ItemsPerPage,
    [property: JsonPropertyName("Resources")] IReadOnlyList<T> Resources)
{
    private const string SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";

    public static ScimList<T> From(ScimPaging paging, int totalResults, IReadOnlyList<T> page)
        => new([SCHEMA], totalResults, paging.StartIndex, page.Count, page);
}
