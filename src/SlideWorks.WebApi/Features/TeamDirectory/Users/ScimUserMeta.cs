namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// LastModified is the last change of access, which is the only change SlideWorks stamps on a person.
public sealed record ScimUserMeta(string ResourceType, DateTime Created, DateTime LastModified, string Location);
