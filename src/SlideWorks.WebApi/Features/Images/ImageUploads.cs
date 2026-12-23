using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Images;

// Images on a deck (K11): upload_image makes an image and a one-time upload URL, PUT /api/uploads/{token} brings its
// bytes, and GET /api/images/{id} serves them to whoever may view the deck.
//
// The upload token is 256 random bits, stored only as its SHA-256 hash (SecretTokens), and valid for 10 minutes. It works
// only while the deck's owner is still approved, so rejecting or revoking a presenter stops their outstanding uploads. It
// is consumed by one conditional update, so of two PUTs racing with it exactly one stores the image and the other gets 404. A body that is
// too big or isn't the declared type is refused before the token is consumed, so the agent can PUT the right bytes again.
[RegisterPerRequest]
public class ImageUploads(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    IDeckEvents events,
    IPublicUrls urls,
    ImageStore store,
    IBlobStore blobs,
    RenderSessions renderSessions,
    IAudienceSessions audienceSessions,
    TimeProvider clock,
    ILogger<ImageUploads> logger)
{
    public const string TOOL = "upload_image";
    public const string MANY_TOOL = "upload_images";
    public const string UPLOAD_NOT_FOUND = "Upload not found";
    public const string IMAGE_NOT_FOUND = "Image not found";

    private const int NAME_MAX_LENGTH = 200;
    private const int MAX_FILES_PER_CALL = 30;
    private const string ID_PREFIX = "img_";
    private const int ID_RANDOM_LENGTH = 10;
    private const string ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    private static readonly TimeSpan UPLOAD_LIFETIME = TimeSpan.FromMinutes(10);

    // Owner only: anyone else, like an unknown deck, gets "Deck not found". name is a label for people (the change log
    // says "started uploading story-map.png", because the upload may never complete); it never reaches a file path.
    // The one upload path for upload_image and POST /api/decks/{id}/images (L6): tool is the MCP tool's name for the
    // change log when an agent calls, and null from the web.
    public async Task<UploadImageResult> CreateAsync(string deckId, string? name, string? contentType, string? tool)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var (image, token) = NewImage(deckId, name, contentType);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            db.DeckImages.Add(image);
            await db.SaveChangesAsync();
            await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool, $"started uploading {image.Name}"));
            await transaction.CommitAsync();
        }
        await events.PublishAsync(new DeckChanged(deckId));
        return new UploadImageResult(image.Id, UploadUrl(token), "PUT", (int)UPLOAD_LIFETIME.TotalSeconds);
    }

    // upload_images: the same rules as CreateAsync for every file, in one transaction. Every file is checked before the
    // first row is added, and the rows and their change-log entries commit together, so a refusal writes nothing.
    public async Task<UploadImagesResult> CreateManyAsync(string deckId, IReadOnlyList<UploadImagesFile>? files, string tool)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (files is null || files.Count < 1 || files.Count > MAX_FILES_PER_CALL)
        {
            throw new BadRequestException($"files: between 1 and {MAX_FILES_PER_CALL} files");
        }

        var started = new List<(DeckImage Image, string Token)>();
        for (var i = 0; i < files.Count; i++)
        {
            started.Add(NewImage(deckId, files[i]?.Name, files[i]?.ContentType, $"files[{i}]."));
        }
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            db.DeckImages.AddRange(started.Select(s => s.Image));
            await db.SaveChangesAsync();
            foreach (var (image, _) in started)
            {
                await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool, $"started uploading {image.Name}"));
            }
            await transaction.CommitAsync();
        }
        await events.PublishAsync(new DeckChanged(deckId));
        return new UploadImagesResult([.. started.Select(s => new UploadImagesItem(s.Image.Id, s.Image.Name, UploadUrl(s.Token), "PUT", (int)UPLOAD_LIFETIME.TotalSeconds))]);
    }

    private string UploadUrl(string token) => $"{urls.Base}/api/uploads/{token}";

    // A new image row, not yet saved, and the token its upload URL carries. fieldPrefix names the file in a refusal.
    private (DeckImage Image, string Token) NewImage(string deckId, string? name, string? contentType, string fieldPrefix = "")
    {
        var label = CheckName(name ?? "", fieldPrefix);
        var type = ImageTypes.Normalise(contentType ?? "") ?? throw new BadRequestException($"{fieldPrefix}contentType: must be {ImageTypes.ACCEPTED_LIST}");

        var token = SecretTokens.New();
        var image = new DeckImage
        {
            Id = ID_PREFIX + RandomNumberGenerator.GetString(ALPHABET, ID_RANDOM_LENGTH),
            DeckId = deckId,
            Name = label,
            ContentType = type,
            UploadTokenHash = SecretTokens.Hash(token),
            UploadExpiresAt = clock.GetUtcNow() + UPLOAD_LIFETIME,
        };
        return (image, token);
    }

    // A completed image copied onto another deck, already uploaded. Returns the new image's id. The file is in place
    // before the row is added; the caller deletes it with DeleteFileAsync when the surrounding write does not commit.
    public async Task<string> CopyCompletedAsync(DeckImage source, string targetDeckId, CancellationToken cancellationToken = default)
    {
        if (source.UploadedAt is null)
        {
            throw new BadRequestException("like: that deck's logo has not finished uploading");
        }

        await using var from = await blobs.OpenAtAsync(ImageStore.KeyFor(source.DeckId, source.Id), 0, cancellationToken)
            ?? throw new BadRequestException("like: that deck's logo file is missing");

        var id = ID_PREFIX + RandomNumberGenerator.GetString(ALPHABET, ID_RANDOM_LENGTH);
        var key = ImageStore.KeyFor(targetDeckId, id);
        var size = await blobs.PutAsync(key, from, source.ContentType, cancellationToken);
        db.DeckImages.Add(new DeckImage
        {
            Id = id,
            DeckId = targetDeckId,
            Name = source.Name,
            ContentType = source.ContentType,
            SizeBytes = size,
            StoragePath = key,
            UploadedAt = clock.GetUtcNow(),
        });
        return id;
    }

    public Task DeleteFileAsync(string deckId, string imageId) => blobs.DeleteAsync(ImageStore.KeyFor(deckId, imageId), CancellationToken.None);

    // 404 for a token that is unknown, used or expired, or whose deck's owner is no longer approved; 413 over 10 MB; 400 when the bytes aren't the declared type. The
    // file is written to a temp file, checked, moved into place, and only then is UploadedAt set; a failure on the way
    // leaves no file and UploadedAt null.
    public async Task CompleteAsync(string token, Stream body, long? contentLength, CancellationToken cancellationToken)
    {
        var hash = SecretTokens.Hash(token);
        var image = await LiveUpload(hash).AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        if (image == null)
        {
            throw new NotFoundException(UPLOAD_NOT_FOUND);
        }
        if (contentLength > ImageStore.MAX_BYTES)
        {
            throw new PayloadTooLargeException(ImageStore.TooLargeMessage);
        }

        // In flight from here to the end, so the sweeper never takes this row or its temp file out from under the request.
        using var inFlight = store.BeginUpload(image.Id);
        var (temp, size) = await store.WriteTempAsync(body, cancellationToken);
        try
        {
            if (!ImageTypes.Matches(image.ContentType, await ImageStore.HeaderOfAsync(temp, cancellationToken)))
            {
                throw new BadRequestException($"The body is not a {ImageTypes.Label(image.ContentType)} image, the type upload_image declared");
            }
            await ConsumeAsync(image.Id, hash);
            await StoreAsync(image, temp, size, cancellationToken);
        }
        finally
        {
            // Best-effort: by now the blob and the row may have committed, so a staging file that will not go must not turn
            // the success into an error. The sweeper removes it once it is released.
            try
            {
                File.Delete(temp);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                logger.LogWarning(e, "Could not delete the staging file of an uploaded image; the sweeper will remove it");
            }
            finally
            {
                store.ReleaseTemp(temp);
            }
        }
    }

    // The image's file when its upload has completed and the caller may view its deck; otherwise 404, the same for an
    // unknown image as for a forbidden one. A guest (guestId, from the sw_guest cookie) may also view the images of a deck
    // with an open session (J3): they are on the slides they are following.
    public async Task<StoredImage> OpenAsync(string imageId, string? guestId = null)
    {
        var image = await db.DeckImages.AsNoTracking().SingleOrDefaultAsync(i => i.Id == imageId && i.UploadedAt != null);
        // A headless render page reads its own deck's images with its render token (L9), whoever the deck is shared with.
        if (image == null || !await MayViewAsync(image.DeckId, guestId))
        {
            throw new NotFoundException(IMAGE_NOT_FOUND);
        }
        var content = await blobs.OpenAtAsync(ImageStore.KeyFor(image.DeckId, image.Id), 0, CancellationToken.None)
            ?? throw new NotFoundException(IMAGE_NOT_FOUND);
        return new StoredImage(content, image.ContentType, $"\"{image.Id}.{image.UploadedAt!.Value.ToUnixTimeMilliseconds()}\"");
    }

    private async Task<bool> MayViewAsync(string deckId, string? guestId)
        => await db.Decks.AnyAsync(d => d.Id == deckId)
            && (renderSessions.AllowsImagesOf(deckId)
                || await access.CanViewAsync(deckId, actor)
                || (guestId is not null && (await audienceSessions.ForDeckAsync(deckId))?.Phase == AudiencePhase.Live));

    // The image whose upload this token still opens: unused, unexpired, and on a deck whose owner is approved now.
    private IQueryable<DeckImage> LiveUpload(string hash)
    {
        var now = clock.GetUtcNow();
        return db.DeckImages.Where(i => i.UploadTokenHash == hash && i.UploadedAt == null && i.UploadExpiresAt > now
            && db.Decks.Any(d => d.Id == i.DeckId && db.Users.Any(u => u.Id == d.OwnerId && u.Access == UserAccess.Approved)));
    }

    // Takes the token: only the first caller still holding a live token changes the row, and the checks run again in the
    // same statement, so an owner rejected while the body was arriving gets nothing stored.
    private async Task ConsumeAsync(string imageId, string hash)
    {
        var taken = await LiveUpload(hash).Where(i => i.Id == imageId)
            .ExecuteUpdateAsync(set => set.SetProperty(i => i.UploadTokenHash, (string?)null));
        if (taken == 0)
        {
            throw new NotFoundException(UPLOAD_NOT_FOUND);
        }
    }

    // Moves the checked file into place, then marks the upload complete, in one transaction under the deck's write lock
    // (C6, deck:<deck id>) that ImageSweeper takes too: a sweep that removes the row has committed before this moves a
    // file in, or finds the row finished and leaves it. If marking it fails, or the sweeper removed the row, the file goes
    // too. A commit that throws is ambiguous (the row may have committed), so its file is kept.
    private async Task StoreAsync(DeckImage image, string temp, long size, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.LockAsync($"deck:{image.DeckId}", cancellationToken);
        if (!await db.Decks.AnyAsync(d => d.Id == image.DeckId, cancellationToken))
        {
            throw new NotFoundException(UPLOAD_NOT_FOUND);
        }
        var stored = await store.CommitAsync(temp, image.DeckId, image.Id, image.ContentType, cancellationToken);
        try
        {
            var marked = await db.DeckImages.Where(i => i.Id == image.Id).ExecuteUpdateAsync(set => set
                .SetProperty(i => i.UploadedAt, clock.GetUtcNow())
                .SetProperty(i => i.SizeBytes, size)
                .SetProperty(i => i.StoragePath, stored), cancellationToken);
            if (marked == 0)
            {
                throw new NotFoundException(UPLOAD_NOT_FOUND);
            }
        }
        catch
        {
            // Certainly before the commit: nothing was marked, so the file goes.
            await blobs.DeleteAsync(stored, CancellationToken.None);
            throw;
        }
        try
        {
            await transaction.CommitAsync(cancellationToken);
        }
        catch (Exception e) when (LogBlobKept(e))
        {
            throw;
        }
    }

    // Ambiguous: the commit may have reached the database before the failure, and the row then refers to this blob. The
    // blob stays; deleting it could break a completed image. Logs from an exception filter and never handles it.
    private bool LogBlobKept(Exception e)
    {
        logger.LogError(e, "Committing an image upload failed; its blob is kept because the row may have committed");
        return false;
    }

    private static string CheckName(string name, string fieldPrefix)
    {
        if (name.Any(char.IsControl))
        {
            throw new BadRequestException($"{fieldPrefix}name: must not contain control characters");
        }
        var label = name.Trim();
        if (label.Length == 0)
        {
            throw new BadRequestException($"{fieldPrefix}name: required");
        }
        if (label.Length > NAME_MAX_LENGTH)
        {
            throw new BadRequestException($"{fieldPrefix}name: at most {NAME_MAX_LENGTH} characters");
        }
        return label;
    }
}
