using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews;

// The uploaded files of one person's preview key, by the names a slide or picture uses.
public interface IPreviewFiles
{
    Task<IReadOnlyList<DrawFile>> FilesAsync(Guid ownerId, string key, IReadOnlyList<string> names, CancellationToken ct);
}
