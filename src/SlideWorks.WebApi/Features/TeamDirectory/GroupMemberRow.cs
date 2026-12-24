namespace SlideWorks.WebApi.Features.TeamDirectory;

// One live membership. Built with an object initialiser, so EF can keep composing a query over its properties.
public sealed record GroupMemberRow
{
    public required string GroupId { get; init; }

    public required string Email { get; init; }
}
