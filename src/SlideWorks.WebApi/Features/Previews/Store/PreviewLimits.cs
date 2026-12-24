namespace SlideWorks.WebApi.Features.Previews.Store;

public static class PreviewLimits
{
    // How long a preview, its files and a picture draft are kept.
    public static readonly TimeSpan LIFETIME = TimeSpan.FromHours(24);

    public const int MAX_FILES = 30;

    public const long MAX_FILES_BYTES = 100 * 1024 * 1024;

    public const int MAX_NAME_BYTES = 255;
}
