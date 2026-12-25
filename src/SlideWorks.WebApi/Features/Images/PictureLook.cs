using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Templates;

namespace SlideWorks.WebApi.Features.Images;

// The template a picture is drawn on, and the look it is drawn with.
public sealed record PictureLook(ResolvedTemplate Template, LookView Look);
