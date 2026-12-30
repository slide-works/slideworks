using SlideWorks.WebApi.Features.Templates.Layouts;

namespace SlideWorks.WebApi.Infrastructure.Rendering;

// A measured custom layout: the PNG of its maximum render, and what the layout page found in all of its renders.
public sealed record RenderedLayout(byte[] Png, LayoutMeasurement Measurement);
