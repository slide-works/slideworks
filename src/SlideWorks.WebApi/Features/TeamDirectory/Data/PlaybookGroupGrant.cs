using SlideWorks.WebApi.Features.Sharing;

namespace SlideWorks.WebApi.Features.TeamDirectory.Data;

// A playbook shared with a team. MembersWhenShared is how many were on it then. Removing sets RemovedAt; adding again clears it.
public class PlaybookGroupGrant
{
    public required string PlaybookId { get; set; }

    public required string GroupId { get; set; }

    public DeckViewerAccess Access { get; set; } = DeckViewerAccess.Read;

    public int MembersWhenShared { get; set; }

    public DateTimeOffset AddedAt { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }
}
