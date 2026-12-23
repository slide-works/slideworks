using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Data;

// A started upload: the one-time token's hash, and who it is for, since the PUT that uses it has no signed-in person.
public class PageFileUpload
{
    public required string TokenHash { get; set; }

    public Guid OwnerId { get; set; }

    // For the owner check only: the finished file is unattached.
    public required string PageId { get; set; }

    public required string Name { get; set; }

    public required string ChangedByName { get; set; }

    public ActorVia ChangedVia { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }
}
