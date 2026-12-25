using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Previews.Store;

// IPageSlideSource over the preview tables.
public sealed class StoredPageSlideSource(PostgresAppDbContext db, PreviewImages images) : IPageSlideSource
{
    public async Task<DraftSlideDrawing?> LoadAsync(PageSlideWork work, CancellationToken ct)
    {
        var preview = await db.Previews.AsNoTracking().SingleOrDefaultAsync(p => p.Id == work.PreviewId && p.Run == work.Run, ct);
        if (preview is null)
        {
            return null;
        }

        using var slides = JsonDocument.Parse(preview.SlidesJson!);
        var existing = await images.OfAsync(preview.Id, preview.OwnerId, ct);
        return new DraftSlideDrawing(
            preview.TemplateRef!,
            preview.TemplateVersion!.Value,
            preview.Title!,
            preview.SlidesJson!,
            work.Number,
            [.. existing.Keys],
            images.Files(existing, ImageSlots.NamesIn(slides.RootElement[work.Number - 1])));
    }
}
