using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews;

public static class PreviewFilesRegistration
{
    public static IServiceCollection AddPreviewFiles(this IServiceCollection services) =>
        services.AddScoped<IPreviewFiles, NotBuilt>();

    // TODO: replaced by the files of the preview tables.
    private sealed class NotBuilt : IPreviewFiles
    {
        public Task<IReadOnlyList<DrawFile>> FilesAsync(Guid ownerId, string key, IReadOnlyList<string> names, CancellationToken ct)
            => throw new NotSupportedException("Preview files are not built yet.");
    }
}
