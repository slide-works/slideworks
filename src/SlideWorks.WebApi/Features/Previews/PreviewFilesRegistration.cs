using SlideWorks.WebApi.Features.Previews.Store;

namespace SlideWorks.WebApi.Features.Previews;

public static class PreviewFilesRegistration
{
    // Only drawing calls it, and nothing reads preview files with server previews off.
    public static IServiceCollection AddPreviewFiles(this IServiceCollection services) =>
        services.AddScoped<IPreviewFiles, StoredPreviewFiles>();
}
