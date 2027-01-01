namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// A slide a file goes with. The row stays when the slide is soft-deleted, so readers count live slides only.
public class DeckFileSlide
{
    public required string FileId { get; set; }

    public Guid SlideId { get; set; }
}
