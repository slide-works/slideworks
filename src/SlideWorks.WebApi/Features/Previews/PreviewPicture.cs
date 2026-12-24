using SlideWorks.WebApi.Features.Checks;

namespace SlideWorks.WebApi.Features.Previews;

public sealed record PreviewPicture(int Number, byte[] Png, IReadOnlyList<SlideFinding> Findings);
