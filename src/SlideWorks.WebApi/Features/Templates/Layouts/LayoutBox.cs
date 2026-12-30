namespace SlideWorks.WebApi.Features.Templates.Layouts;

// Where something stands on the 1920 by 1080 slide, in whole pixels.
public sealed record LayoutBox(int Left, int Top, int Right, int Bottom);
