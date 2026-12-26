namespace SlideWorks.WebApi.Features.Images;

// The 17 picture kinds (C5), frozen and in this order. Client/pictures/kinds/ has one file per name.
public static class PictureKinds
{
    public static IReadOnlyList<string> Names { get; } =
        ["line", "before-after", "stacked", "slope", "heatmap", "waterfall", "small-multiples", "architecture", "sequence", "browser", "phones", "trace", "api", "code", "scatter", "box-plot", "confidence-interval"];
}
