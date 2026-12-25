using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews.Data;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// A picture draft as image_guide leaves it: the row and its file. Nothing public makes one without drawing it.
public static class PictureDraftSeed
{
    private const string ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

    public static string NewId() => "img_" + RandomNumberGenerator.GetString(ALPHABET, 10);

    public static async Task<string> AddAsync(
        WebApplicationFactory<ApiMarker> factory, Guid owner, DateTimeOffset now, byte[] bytes, TimeSpan? lifetime = null, string? id = null)
    {
        id ??= NewId();
        var key = $"picture-drafts/{id}";
        using var content = new MemoryStream(bytes);
        await factory.Services.GetRequiredService<IBlobStore>().PutAsync(key, content, "image/png", CancellationToken.None);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        db.PictureDrafts.Add(new PictureDraft
        {
            Id = id,
            OwnerId = owner,
            Name = "Release numbers",
            BlobKey = key,
            SizeBytes = bytes.Length,
            Width = 1200,
            Height = 700,
            CreatedAt = now,
            ExpiresAt = now + (lifetime ?? TimeSpan.FromHours(24)),
        });
        await db.SaveChangesAsync();
        return id;
    }

    // The deck the draft went to, or null while no deck has it.
    public static async Task<string?> UsedInAsync(WebApplicationFactory<ApiMarker> factory, string id)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        return await db.PictureDrafts.Where(d => d.Id == id).Select(d => d.UsedInDeckId).SingleAsync();
    }
}
