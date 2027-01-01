using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Features.DeckFiles.Mcp;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// IDeckFileLinks over the database and the blob store (SW-569 C4). Changes go through IDeckFiles and DeckFileStore, so an
// agent and a person obey the same rules. A token is 256 random bits kept only as its hash and lives 10 minutes.
[RegisterPerRequest]
public class DeckFileLinks(
    AppDbContext db,
    DeckFileAgentAccess access,
    IDeckFiles files,
    IDeckFileViews views,
    DeckFileStore store,
    IBlobStore blobs,
    IPublicUrls urls,
    TimeProvider clock) : IDeckFileLinks
{
    public const string UPLOAD_ROUTE = "api/deck-files/uploads";
    public const string DOWNLOAD_ROUTE = "api/deck-files/downloads";

    private const string UPLOAD_TOOL = "upload_deck_file";
    private const string UPDATE_TOOL = "update_deck_file";
    private const string REMOVE_TOOL = "remove_deck_file";
    private const string EXPIRES_LABEL = "in 10 minutes";
    private const int TOKEN_MAX_LENGTH = 128;
    private static readonly TimeSpan LINK_LIFETIME = TimeSpan.FromMinutes(10);

    public async Task<DeckFileUploadLink> StartUploadAsync(string deckId, string name, IReadOnlyList<int>? slides, string? note, string? replaces, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await access.RequireDeckAsync(deckId, actor);
        var label = DeckFileNames.Check(name);
        if (note is { Length: > DeckFileLimits.NOTE_MAX })
        {
            throw DeckFileRefusals.NoteTooLong();
        }

        var live = await db.DeckFiles.AsNoTracking().Where(f => f.DeckId == deckId && f.RemovedAt == null).ToListAsync(cancellationToken);
        if (replaces is not null && !live.Exists(f => f.Id == replaces))
        {
            throw DeckFileRefusals.FileNotFound();
        }

        var key = DeckFileNames.KeyOf(label);
        if (live.Find(f => f.NameKey == key && f.Id != replaces) is { } taken)
        {
            var refused = DeckFileRefusals.NameTaken(taken.Name, taken.Id);
            throw replaces is null ? WithReplaceHint(refused) : refused;
        }

        if (replaces is null && live.Count >= DeckFileLimits.FILES_MAX)
        {
            throw DeckFileRefusals.Full();
        }

        var slideIds = slides is null ? null : await SlideIdsAsync(deckId, slides, cancellationToken);
        var token = SecretTokens.New();
        var upload = new DeckFileUpload
        {
            TokenHash = SecretTokens.Hash(token),
            DeckId = deckId,
            FileId = replaces ?? DeckFile.NewId(),
            Replaces = replaces is not null,
            Name = label,
            Note = note,
            SlideIdsJson = slideIds is null ? null : JsonSerializer.Serialize(slideIds),
            UserId = actor.PresenterId!.Value,
            ActorName = actor.Name ?? "",
            ExpiresAt = clock.GetUtcNow() + LINK_LIFETIME,
        };
        db.DeckFileUploads.Add(upload);
        await db.SaveChangesAsync(cancellationToken);
        return new DeckFileUploadLink(upload.FileId, $"{urls.Base}/{UPLOAD_ROUTE}/{token}", EXPIRES_LABEL);
    }

    public async Task<DeckFileUploaded> CompleteUploadAsync(string token, Stream body, long? declaredBytes, CancellationToken cancellationToken)
    {
        var hash = HashOf(token);
        var now = clock.GetUtcNow();
        var upload = await db.DeckFileUploads.AsNoTracking().SingleOrDefaultAsync(u => u.TokenHash == hash && u.UsedAt == null && u.ExpiresAt > now, cancellationToken)
            ?? throw DeckFileRefusals.AddressGone();
        await access.RequireAddressHolderAsync(upload.UserId, upload.DeckId, cancellationToken);
        if (declaredBytes > DeckFileLimits.BYTES_MAX)
        {
            throw DeckFileRefusals.TooLarge();
        }

        // Only the first caller with a live token changes the row, before a byte of the body is read.
        var spent = await db.DeckFileUploads
            .Where(u => u.TokenHash == hash && u.UsedAt == null && u.ExpiresAt > now)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.UsedAt, now), cancellationToken);
        if (spent != 1)
        {
            throw DeckFileRefusals.AddressGone();
        }

        var received = await store.ReceiveAsync(upload.DeckId, body, cancellationToken);
        var save = new DeckFileSave(
            upload.DeckId,
            upload.FileId,
            !upload.Replaces,
            new DeckFileActor(upload.ActorName, ActorKind.Agent, ActorVia.Mcp, upload.UserId),
            UPLOAD_TOOL,
            ct => access.RequireAddressHolderAsync(upload.UserId, upload.DeckId, ct))
        {
            Name = upload.Name,
            Note = upload.Note,
            SlideIds = upload.SlideIdsJson is null ? null : JsonSerializer.Deserialize<List<Guid>>(upload.SlideIdsJson),
            ToAudience = upload.ToAudience,
        };
        try
        {
            var saved = await store.SaveAsync(save, received, cancellationToken);
            return new DeckFileUploaded(saved.FileId, saved.Name, saved.Version, DeckFileNames.SizeLabel(received.Bytes));
        }
        catch (DeckFileRefusedException refused) when (!upload.Replaces && refused.FileId is not null)
        {
            throw WithReplaceHint(refused);
        }
    }

    public async Task<ListDeckFilesResult> ListAsync(string deckId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await access.RequireDeckAsync(deckId, actor);
        var items = (await views.ForDeckAsync(deckId)).Items;
        var ids = items.Select(f => f.Id).ToList();
        var versions = (await db.DeckFileVersions.AsNoTracking()
                .Where(v => ids.Contains(v.FileId))
                .Select(v => new { v.Id, v.FileId, v.Number })
                .ToListAsync(cancellationToken))
            .ToDictionary(v => (v.FileId, v.Number), v => v.Id);
        var expiresAt = clock.GetUtcNow() + LINK_LIFETIME;
        var listed = new List<ListedDeckFile>(items.Count);
        foreach (var file in items)
        {
            var token = SecretTokens.New();
            db.DeckFileDownloads.Add(new DeckFileDownload
            {
                TokenHash = SecretTokens.Hash(token),
                FileId = file.Id,
                VersionId = versions[(file.Id, file.Version)],
                UserId = actor.PresenterId!.Value,
                ExpiresAt = expiresAt,
            });
            listed.Add(new ListedDeckFile(
                file.Id, file.Name, file.Size, file.Version, [.. file.Slides.Select(s => s.Number)], file.Note, $"{urls.Base}/{DOWNLOAD_ROUTE}/{token}"));
        }

        await db.SaveChangesAsync(cancellationToken);
        return new ListDeckFilesResult(listed, EXPIRES_LABEL);
    }

    public async Task<UpdateDeckFileResult> UpdateAsync(string fileId, string? name, IReadOnlyList<int>? slides, string? note, ICurrentActor actor, CancellationToken cancellationToken)
    {
        var file = await access.RequireFileAsync(fileId, actor, cancellationToken);
        var slideIds = slides is null ? null : await SlideIdsAsync(file.DeckId, slides, cancellationToken);
        var view = await AsFileAsync(() => files.ChangeAsync(file.DeckId, fileId, name, note, slideIds, actor, UPDATE_TOOL, cancellationToken));
        return new UpdateDeckFileResult(view.Id, view.Name, [.. view.Slides.Select(s => s.Number)], view.Note);
    }

    public async Task<RemoveDeckFileResult> RemoveAsync(string fileId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        var file = await access.RequireFileAsync(fileId, actor, cancellationToken);
        return await AsFileAsync(async () =>
        {
            await files.RemoveAsync(file.DeckId, fileId, actor, REMOVE_TOOL, cancellationToken);
            return new RemoveDeckFileResult(fileId, true);
        });
    }

    public async Task<DeckFileContent> OpenDownloadAsync(string token, CancellationToken cancellationToken)
    {
        var hash = HashOf(token);
        var now = clock.GetUtcNow();
        var download = await db.DeckFileDownloads.AsNoTracking().SingleOrDefaultAsync(d => d.TokenHash == hash && d.ExpiresAt > now, cancellationToken)
            ?? throw DeckFileRefusals.AddressGone();
        var file = await db.DeckFiles.AsNoTracking().SingleOrDefaultAsync(f => f.Id == download.FileId && f.RemovedAt == null, cancellationToken)
            ?? throw DeckFileRefusals.AddressGone();
        await access.RequireAddressHolderAsync(download.UserId, file.DeckId, cancellationToken);
        var content = await blobs.OpenAtAsync(DeckFileStore.BlobKeyOf(file.DeckId, download.VersionId), 0, cancellationToken)
            ?? throw new InvalidOperationException($"Deck file version {download.VersionId} has no blob.");
        return new DeckFileContent(file.Name, DeckFileStore.CONTENT_TYPE, content);
    }

    // The ids of the live slides with these numbers, from 1. An unknown number is worded as the other tools word it.
    private async Task<IReadOnlyList<Guid>> SlideIdsAsync(string deckId, IReadOnlyList<int> numbers, CancellationToken cancellationToken)
    {
        var live = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .Select(s => s.Id)
            .ToListAsync(cancellationToken);
        return numbers.Any(n => n < 1 || n > live.Count)
            ? throw new BadRequestException($"slides: no slide {numbers.First(n => n < 1 || n > live.Count)}; the deck has {live.Count}")
            : [.. numbers.Distinct().Select(n => live[n - 1])];
    }

    // IDeckFiles speaks of the deck when access ends after the check above. An agent that named a file is told, as
    // before the check, that the file isn't there.
    private static async Task<T> AsFileAsync<T>(Func<Task<T>> change)
    {
        try
        {
            return await change();
        }
        catch (DeckFileRefusedException refused) when (refused.Error == DeckFileRefusals.NotEditor().Error)
        {
            throw DeckFileRefusals.FileNotFound();
        }
        catch (NotFoundException)
        {
            throw DeckFileRefusals.FileNotFound();
        }
    }

    // The agent can't press Replace, so it is told how to.
    private static DeckFileRefusedException WithReplaceHint(DeckFileRefusedException taken)
        => new(taken.Status, taken.Error, $"{taken.Message} To replace it, call again with replaces: \"{taken.FileId}\".", taken.FileId);

    // A token of ours is 43 characters; anything much longer is not one, and is not worth hashing.
    private static string HashOf(string token)
        => token.Length <= TOKEN_MAX_LENGTH ? SecretTokens.Hash(token) : throw DeckFileRefusals.AddressGone();
}
