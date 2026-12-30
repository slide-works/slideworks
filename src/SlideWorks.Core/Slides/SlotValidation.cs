namespace SlideWorks.Core.Slides;

// Collects what one validation pass finds: the failures, each naming its path, and the image ids
// that image slots point at. It keeps at most MAX_ERRORS messages, so a hostile slide can't grow the
// error text (returned whole as the 400 body and the MCP tool error) with its own size.
public sealed class SlotValidation
{
    public const int MAX_ERRORS = 20;

    private readonly List<string> _errors = [];
    private readonly List<string> _imageIds = [];
    private readonly List<FitRegion> _regions = [];

    // The glyph widths the fit rules wrap text with: the built-in fonts', unless the deck's template brings its own.
    public FitWidths Widths { get; init; } = FitWidths.Default;

    // The quiz title the slide already has, which HeadingRules doesn't check again; null on a new slide.
    public string? KeptTitle { get; init; }

    // The timer HeadingRules leaves room for: the one the slide will have, or null for none and on a slide that can't hold one.
    public SlideTimer? Timer { get; init; }

    // Every failure counted, including those past MAX_ERRORS.
    public int ErrorCount { get; private set; }

    public IReadOnlyList<string> Errors => ErrorCount > _errors.Count
        ? [.. _errors, $"…and {ErrorCount - _errors.Count} more"]
        : _errors;

    public IReadOnlyList<string> ImageIds => _imageIds;

    // Every region a fit check measured, in the order the layout measured them.
    public IReadOnlyList<FitRegion> Regions => _regions;

    public void RecordFit(FitRegion region) => _regions.Add(region);

    public void Fail(string path, string message)
    {
        if (_errors.Count < MAX_ERRORS)
        {
            _errors.Add($"{path}: {message}");
        }

        ErrorCount++;
    }

    public void AddImage(string imageId)
    {
        if (!_imageIds.Contains(imageId, StringComparer.Ordinal))
        {
            _imageIds.Add(imageId);
        }
    }
}
