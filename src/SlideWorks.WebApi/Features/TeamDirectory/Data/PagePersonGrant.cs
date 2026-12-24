using SlideWorks.WebApi.Features.Sharing;

namespace SlideWorks.WebApi.Features.TeamDirectory.Data;

// A page shared with one person by email. Removing sets RemovedAt; adding again clears it.
public class PagePersonGrant
{
    public required string PageId { get; set; }

    public required string Email { get; set; }

    public DeckViewerAccess Access { get; set; } = DeckViewerAccess.Read;

    public DateTimeOffset AddedAt { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }
}
