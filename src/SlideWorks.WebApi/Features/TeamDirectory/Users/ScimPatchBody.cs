namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

public sealed record ScimPatchBody(IReadOnlyList<ScimPatchOperation?>? Operations);
