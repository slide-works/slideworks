namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// A refusal on the listener: thrown anywhere under a request, it becomes a SCIM error (ListenerPipeline). The message
// is the error's detail, so it is worded by the server and never holds an email address or a name.
public sealed class ScimException(int status, string detail, string? scimType = null) : Exception(detail)
{
    public int Status { get; } = status;

    // RFC 7644 section 3.12: invalidFilter, invalidValue, uniqueness, mutability and so on, where the RFC has one.
    public string? ScimType { get; } = scimType;
}
