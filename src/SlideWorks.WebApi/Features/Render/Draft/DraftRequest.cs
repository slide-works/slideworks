namespace SlideWorks.WebApi.Features.Render.Draft;

// The body of POST /api/render/draft: the slides an agent wrote on its own computer, with the names of the image files it
// holds. The bytes of those files are never sent. Everything is optional here so that the token is checked before the
// body: a required property would be refused by model validation first.
public sealed record DraftRequest(
    string? Template = null,
    int? Version = null,
    string? Title = null,
    IReadOnlyList<DraftSlideRequest?>? Slides = null,
    IReadOnlyList<string>? Images = null);
