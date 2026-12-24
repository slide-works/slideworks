using System.Text.Json;

namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// Value is Undefined when the operation has none, which is not the same as a null one.
public sealed record GroupPatchOperation(string? Op, string? Path, JsonElement Value);
