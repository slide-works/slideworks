namespace SlideWorks.WebApi.Features.Decks.Folders;

// One person's folder on the decks page. Never hard-deleted: DeletedAt is set, and a placement that names it then reads
// as no folder.
public class DeckFolder
{
    public const string ID_PREFIX = "fld_";

    public const int NAME_MAX = 60;

    public required string Id { get; set; }

    public Guid OwnerId { get; set; }

    public required string Name { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
