using System.Globalization;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// The error body of RFC 7644 section 3.12. The status is a string there.
public sealed record ScimError(IReadOnlyList<string> Schemas, string Status, string? ScimType, string Detail)
{
    public const string SCHEMA = "urn:ietf:params:scim:api:messages:2.0:Error";

    public static ScimError From(int status, string detail, string? scimType)
        => new([SCHEMA], status.ToString(CultureInfo.InvariantCulture), scimType, detail);
}
