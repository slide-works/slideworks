namespace SlideWorks.WebApi.Features.Previews.Mcp;

// What a run drew. Failed is the reason of each slide that could not be drawn, by number. Replaced: a newer run has
// started.
public sealed record PageSlidesDrawn(
    IReadOnlyList<int> Drawn,
    IReadOnlyDictionary<int, string> Failed,
    PageSlidesStop Stop,
    bool Replaced);
