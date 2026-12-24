namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

public sealed record GroupMeta(string ResourceType, DateTimeOffset Created, DateTimeOffset LastModified, string Location);
