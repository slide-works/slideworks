using SlideWorks.WebApi.Features.Previews.Data;

namespace SlideWorks.WebApi.Features.Previews.Views;

// Picture is a path that changes with each drawing, or null.
public sealed record PreviewSlideView(
    int Number,
    string Name,
    PreviewSlideState State,
    string? Notes,
    string? Error,
    IReadOnlyList<string> Warnings,
    string? Picture);
