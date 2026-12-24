namespace SlideWorks.WebApi.Features.Previews;

// What one run draws. SlidesJson is the slides as the agent sent them, a JSON array; Slides describes each of its
// entries in order.
public sealed record PreviewSlides(
    string Title,
    string TemplateRef,
    int TemplateVersion,
    string TemplateLabel,
    string SlidesJson,
    IReadOnlyList<SentSlide> Slides);
