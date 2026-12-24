namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// The body of a POST or PUT. Anything else it holds, such as schemas, id or meta, is ignored.
public sealed record GroupRequest(string? ExternalId, string? DisplayName, IReadOnlyList<GroupMemberValue?>? Members);
