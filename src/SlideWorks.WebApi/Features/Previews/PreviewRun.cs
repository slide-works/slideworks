namespace SlideWorks.WebApi.Features.Previews;

// A started run: the numbers of the slides to draw, and of those that keep their picture. A refused slide is in neither.
public sealed record PreviewRun(int Run, IReadOnlyList<int> ToDraw, IReadOnlyList<int> Kept)
{
    public required string PreviewId { get; init; }
}
