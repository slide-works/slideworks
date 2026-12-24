using SlideWorks.WebApi.Features.TeamDirectory.Data;

namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// A group as SCIM sends it (C3). Members is null, and so left out, only when the request excluded it.
public sealed record GroupResource(
    IReadOnlyList<string> Schemas,
    string Id,
    string ExternalId,
    string DisplayName,
    IReadOnlyList<GroupMemberValue>? Members,
    GroupMeta Meta)
{
    private const string SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";

    public static GroupResource From(DirectoryGroup group, IEnumerable<string>? emails, string collection)
        => new(
            [SCHEMA],
            group.Id,
            group.ExternalId,
            group.Name,
            emails?.Order(StringComparer.Ordinal).Select(email => new GroupMemberValue(email)).ToList(),
            new GroupMeta("Group", group.CreatedAt, group.UpdatedAt, $"{collection}/{group.Id}"));
}
