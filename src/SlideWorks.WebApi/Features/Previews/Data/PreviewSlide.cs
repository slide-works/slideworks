namespace SlideWorks.WebApi.Features.Previews.Data;

public class PreviewSlide
{
    public required string PreviewId { get; set; }

    public int Number { get; set; }

    public int Run { get; set; }

    public required string Hash { get; set; }

    public required string Layout { get; set; }

    public string? Name { get; set; }

    public string? Notes { get; set; }

    public PreviewSlideState State { get; set; }

    public string? Error { get; set; }

    public string? FindingsJson { get; set; }

    public string? PictureKey { get; set; }
}
