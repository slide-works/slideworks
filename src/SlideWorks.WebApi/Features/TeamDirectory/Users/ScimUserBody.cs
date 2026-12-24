using System.Text.Json;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// The body of a POST or a PUT. Anything a directory sends beyond these is ignored. Active is left raw for ScimActive.
public sealed record ScimUserBody(string? UserName, string? DisplayName, IReadOnlyList<ScimUserEmail?>? Emails, JsonElement? Active);
