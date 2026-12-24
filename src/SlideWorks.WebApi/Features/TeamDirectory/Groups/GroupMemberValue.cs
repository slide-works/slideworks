namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// One entry of members. The value is an email, not a User id (D4).
public sealed record GroupMemberValue(string? Value);
