using System.Text.Json;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

public sealed record ScimPatchOperation(string? Op, string? Path, JsonElement? Value);
