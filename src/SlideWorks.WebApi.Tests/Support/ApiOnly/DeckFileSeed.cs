using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// Writes a deck's files straight to the database and the blob store, for tests only (SW-569). It checks none of the rules
// the write path keeps, writes no activity and sends no event. Tests still read through public routes. Versions are by the
// deck's owner on the web.
public static class DeckFileSeed
{
    // versions holds each version's bytes, oldest first (one small version when left out); inUse is the Number of the one
    // in use (the newest when left out). slides are the 1-based numbers of the deck's live slides. removed gives a file
    // that has been removed.
    public static async Task<SeededDeckFile> AddAsync(
        WebApplicationFactory<ApiMarker> factory,
        string deckId,
        string name = "handout.pdf",
        IReadOnlyList<byte[]>? versions = null,
        int? inUse = null,
        IReadOnlyList<int>? slides = null,
        string? note = null,
        bool toAudience = false,
        bool removed = false)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var blobs = scope.ServiceProvider.GetRequiredService<IBlobStore>();
        var now = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        var ownerId = await db.Decks.Where(d => d.Id == deckId).Select(d => d.OwnerId).SingleAsync();
        var owner = await db.Users.Where(u => u.Id == ownerId).Select(u => u.Name).SingleAsync();
        var contents = versions ?? [Encoding.UTF8.GetBytes(name)];
        var file = new DeckFile
        {
            Id = DeckFile.NewId(),
            DeckId = deckId,
            Name = name,
            NameKey = DeckFileNames.KeyOf(name),
            Note = note,
            ToAudience = toAudience,
            CurrentVersion = inUse ?? contents.Count,
            CreatedAt = now,
            RemovedAt = removed ? now : null,
        };
        db.DeckFiles.Add(file);
        var versionIds = new List<Guid>();
        for (var index = 0; index < contents.Count; index++)
        {
            var bytes = contents[index];
            var id = Guid.NewGuid();
            using var content = new MemoryStream(bytes, writable: false);
            await blobs.PutAsync(DeckFileStore.BlobKeyOf(deckId, id), content, DeckFileStore.CONTENT_TYPE, CancellationToken.None);
            db.DeckFileVersions.Add(new DeckFileVersion
            {
                Id = id,
                FileId = file.Id,
                Number = index + 1,
                Bytes = bytes.Length,
                Sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes)),
                CreatedAt = now,
                ActorName = owner ?? "",
                ActorKind = ActorKind.Person,
                ActorUserId = ownerId,
                Via = ActorVia.Web,
            });
            versionIds.Add(id);
        }

        var live = await db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null).OrderBy(s => s.Position).Select(s => s.Id).ToListAsync();
        db.DeckFileSlides.AddRange((slides ?? []).Select(number => new DeckFileSlide { FileId = file.Id, SlideId = live[number - 1] }));
        await db.SaveChangesAsync();
        return new SeededDeckFile(file.Id, versionIds);
    }
}
