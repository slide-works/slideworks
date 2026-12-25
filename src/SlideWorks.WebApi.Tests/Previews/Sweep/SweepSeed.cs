using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Features.Previews.Store;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.PreviewStorage.Sweep;

// Rows as the preview store and the queue leave them, each with its blobs. Nothing public makes an old drawing.
public sealed class SweepSeed(WebApplicationFactory<ApiMarker> factory)
{
    // A preview with one drawn slide and one uploaded file.
    public async Task<(string Id, string Picture, string File)> PreviewAsync(Guid owner, DateTimeOffset expiresAt)
    {
        var id = PreviewIds.NewPreview();
        var picture = await BlobAsync(PreviewIds.NewSlidePictureKey(id));
        var file = await BlobAsync(PreviewIds.NewFileKey(id));
        await AddAsync(
            new Preview { Id = id, OwnerId = owner, Key = id, ExpiresAt = expiresAt, CreatedAt = expiresAt - PreviewLimits.LIFETIME },
            new PreviewSlide { PreviewId = id, Number = 1, Hash = "A", Layout = "statement", State = PreviewSlideState.Drawn, PictureKey = picture },
            new PreviewFile { PreviewId = id, Name = "chart.png", ContentType = "image/png", BlobKey = file, UploadedAt = expiresAt });
        return (id, picture, file);
    }

    // A drawing with its deadline that long ago. The database's clock judges it, so the time is the real one.
    public async Task<long> DrawingAsync(TimeSpan past, DrawWork work, string? resultKey, string? workJson = null)
    {
        var deadline = TimeProvider.System.GetUtcNow() - past;
        var job = new DrawJob
        {
            Lane = work.Lane,
            WorkJson = workJson ?? JsonSerializer.Serialize(work),
            State = DrawState.Done,
            CreatedAt = deadline,
            WaitingSince = deadline,
            Deadline = deadline,
            ResultKey = resultKey,
        };
        await AddAsync(job);
        return job.Id;
    }

    public async Task<string> BlobAsync(string? key = null)
    {
        key ??= $"draws/fonts/{Convert.ToHexString(RandomNumberGenerator.GetBytes(10))}";
        using var content = new MemoryStream([1, 2, 3]);
        await factory.Services.GetRequiredService<IBlobStore>().PutAsync(key, content, "application/octet-stream", default);
        return key;
    }

    public Task<bool> StoredAsync(string key) => factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(key, default);

    // The preview's own row, its slides and its files.
    public Task<(int, int, int)> RowsAsync(string id) => QueryAsync(async db => (
        await db.Previews.CountAsync(p => p.Id == id),
        await db.PreviewSlides.CountAsync(s => s.PreviewId == id),
        await db.PreviewFiles.CountAsync(f => f.PreviewId == id)));

    public Task<bool> DraftAsync(string id) => QueryAsync(db => db.PictureDrafts.AnyAsync(d => d.Id == id));

    public Task<bool> DrawingExistsAsync(long id) => QueryAsync(db => db.DrawJobs.AnyAsync(j => j.Id == id));

    public async Task<T> QueryAsync<T>(Func<PostgresAppDbContext, Task<T>> query)
    {
        using var scope = factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>());
    }

    private async Task AddAsync(params object[] rows)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        db.AddRange(rows);
        await db.SaveChangesAsync();
    }
}
