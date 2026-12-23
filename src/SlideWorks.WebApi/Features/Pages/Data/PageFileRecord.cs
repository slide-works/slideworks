using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Data;

// A file of a page. Its bytes are in the blob store under page-files/<id>. PageId is null from the upload until a page save
// joins it, and only its uploader can open it then. Soft-deleted by DeletedAt: the blob stays, but the file opens for nobody.
public class PageFileRecord
{
    public const string ID_PREFIX = "pf_";

    // "pf_" plus 12 characters from the DeckIds alphabet.
    public required string Id { get; set; }

    public Guid OwnerId { get; set; }

    public string? PageId { get; set; }

    public required string Name { get; set; }

    public long Bytes { get; set; }

    // Lowercase hex.
    public required string Sha256 { get; set; }

    // The whole file is valid UTF-8 with no NUL.
    public bool IsText { get; set; }

    public required string ContentType { get; set; }

    // The place in the page's list, from 0.
    public int Position { get; set; }

    // When the file was uploaded or copied: a file never changes afterwards.
    public DateTimeOffset CreatedAt { get; set; }

    // The person's name, also when their agent made the change.
    public required string ChangedByName { get; set; }

    public ActorVia ChangedVia { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
