namespace SlideWorks.WebApi.Features.Pages.Data;

// A download link: the token's hash, the file and the person it was issued for.
public class PageFileDownload
{
    public required string TokenHash { get; set; }

    public required string FileId { get; set; }

    public Guid PersonId { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
}
