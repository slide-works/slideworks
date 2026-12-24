using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// Page slides of run 1; any other run has been replaced.
public sealed class KnownPageSlides : IPageSlideSource, IPreviewFiles
{
    public Task<DraftSlideDrawing?> LoadAsync(PageSlideWork work, CancellationToken ct) =>
        Task.FromResult(work.Run == 1 ? new DraftSlideDrawing("plain", 0, "Release numbers", "[]", work.Number, [], []) : null);

    public Task<IReadOnlyList<DrawFile>> FilesAsync(Guid ownerId, string key, IReadOnlyList<string> names, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<DrawFile>>([.. names.Select(name => new DrawFile($"{key}/{name}", "image/png", _ => Task.FromResult(Stream.Null)))]);
}
