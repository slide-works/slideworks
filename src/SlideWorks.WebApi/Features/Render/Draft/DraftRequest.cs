using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The body of POST /api/render/draft: the slides an agent wrote on its own computer, with the names of the image files it
// holds. The bytes of those files are never sent.
public sealed record DraftRequest(string Template, [property: JsonRequired] int Version, string Title, IReadOnlyList<DraftSlideRequest> Slides, IReadOnlyList<string> Images);
