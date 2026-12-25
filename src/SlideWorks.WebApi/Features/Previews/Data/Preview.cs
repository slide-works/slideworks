namespace SlideWorks.WebApi.Features.Previews.Data;

// A page preview (Postgres only): one per person and Key, its slides replaced in place by each run. Past ExpiresAt
// (TimeProvider) it is not found, and it is later really deleted with its files. The template and slides are null until
// a first run.
public class Preview
{
    // "pv_" plus 10 base62 characters.
    public required string Id { get; set; }

    public Guid OwnerId { get; set; }

    // A page id, "new" for text with no saved page, or "pictures" for image_guide's screenshots.
    public required string Key { get; set; }

    public int Run { get; set; }

    public string? Title { get; set; }

    public string? PageName { get; set; }

    public string? TemplateRef { get; set; }

    public int? TemplateVersion { get; set; }

    public string? TemplateLabel { get; set; }

    // The accepted slides as the server read them, with null for a refused one.
    public string? SlidesJson { get; set; }

    public PreviewState State { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
}
