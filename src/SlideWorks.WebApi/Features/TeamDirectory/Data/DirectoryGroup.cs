namespace SlideWorks.WebApi.Features.TeamDirectory.Data;

// A team, as the deployment's directory names it. Never hard-deleted: the same ExternalId coming back revives the row, and
// with it the grants that point at it.
public class DirectoryGroup
{
    public const string ID_PREFIX = "grp_";

    public const int EXTERNAL_ID_MAX = 256;

    public const int NAME_MAX = 200;

    public required string Id { get; set; }

    public required string ExternalId { get; set; }

    public required string Name { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
