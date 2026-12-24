using System.Text;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Previews.Store;

// The image files of a preview. The token in the address is the credential. The checks run in this order: token, name,
// size, type, then count and total. The same name replaces. Neither a name nor a token is logged.
[RegisterPerRequest(Concrete = true)]
public sealed class PreviewUploads(
    PostgresAppDbContext db,
    IRenderTokens tokens,
    ImageStore store,
    IBlobStore blobs,
    TimeProvider clock,
    ILogger<PreviewUploads> logger) : IPreviewUploads
{
    public const string NAME_REFUSED = "name: must be a file name with no folder";
    public const string TYPE_REFUSED = "The body is not a PNG, JPEG, WebP or GIF image";
    public const string TOO_MANY = "files: at most 30 files and 100 MB for one preview";

    public async Task PutAsync(string previewId, string token, string name, Stream body, long? contentLength, CancellationToken ct)
    {
        if (!tokens.Validate(token, previewId, RenderPurpose.PreviewFiles) || !await Live(previewId).AnyAsync(ct))
        {
            throw new NotFoundException(ImageUploads.UPLOAD_NOT_FOUND);
        }
        if (!IsFileName(name))
        {
            throw new BadRequestException(NAME_REFUSED);
        }
        if (contentLength > ImageStore.MAX_BYTES)
        {
            throw new PayloadTooLargeException(ImageStore.TooLargeMessage);
        }

        var (temp, size) = await store.WriteTempAsync(body, ct);
        try
        {
            var header = await ImageStore.HeaderOfAsync(temp, ct);
            var type = new[] { ImageTypes.PNG, ImageTypes.JPEG, ImageTypes.WEBP, ImageTypes.GIF }
                    .FirstOrDefault(candidate => ImageTypes.Matches(candidate, header))
                ?? throw new BadRequestException(TYPE_REFUSED);
            var file = new PreviewFile
            {
                PreviewId = previewId,
                Name = name,
                ContentType = type,
                SizeBytes = size,
                BlobKey = PreviewIds.NewFileKey(previewId),
                UploadedAt = clock.GetUtcNow(),
            };
            await using (var content = File.OpenRead(temp))
            {
                await blobs.PutAsync(file.BlobKey, content, type, ct);
            }
            await SaveAsync(file, ct);
            logger.LogInformation("Stored a file of {Bytes} bytes for preview {PreviewId}", size, previewId);
        }
        finally
        {
            File.Delete(temp);
            store.ReleaseTemp(temp);
        }
    }

    // Under the preview's row lock, so two uploads can't both pass the limits, and the later of two of one name wins.
    private async Task SaveAsync(PreviewFile file, CancellationToken ct)
    {
        string? replaced;
        var committing = false;
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            await db.Previews.FromSql($"""SELECT * FROM "Previews" WHERE "Id" = {file.PreviewId} FOR UPDATE""").AsNoTracking().ToListAsync(ct);
            // Asked again: the preview may have expired, or its owner been rejected, while the body was arriving.
            if (!await Live(file.PreviewId).AnyAsync(ct))
            {
                throw new NotFoundException(ImageUploads.UPLOAD_NOT_FOUND);
            }
            var files = await db.PreviewFiles.AsNoTracking().Where(f => f.PreviewId == file.PreviewId).ToListAsync(ct);
            var others = files.Where(f => f.Name != file.Name).ToList();
            if (others.Count >= PreviewLimits.MAX_FILES || others.Sum(f => f.SizeBytes) + file.SizeBytes > PreviewLimits.MAX_FILES_BYTES)
            {
                throw new BadRequestException(TOO_MANY);
            }
            replaced = files.SingleOrDefault(f => f.Name == file.Name)?.BlobKey;
            await db.PreviewFiles.Where(f => f.PreviewId == file.PreviewId && f.Name == file.Name).ExecuteDeleteAsync(ct);
            db.PreviewFiles.Add(file);
            await db.SaveChangesAsync(ct);
            db.Entry(file).State = EntityState.Detached;
            committing = true;
            await transaction.CommitAsync(CancellationToken.None);
        }
        catch
        {
            // A commit that threw may have reached the database, and then the row names the blob, so it stays.
            if (!committing)
            {
                await blobs.DeleteAsync(file.BlobKey, CancellationToken.None);
            }
            throw;
        }
        if (replaced is not null)
        {
            await blobs.DeleteAsync(replaced, CancellationToken.None);
        }
    }

    // The preview, unexpired, of an owner who is approved now.
    private IQueryable<Preview> Live(string previewId)
    {
        var now = clock.GetUtcNow();
        return db.Previews.Where(p => p.Id == previewId && p.ExpiresAt > now
            && db.Users.Any(u => u.Id == p.OwnerId && u.Access == UserAccess.Approved));
    }

    // %2F is the one escape a route value keeps, and it means a folder. The engine writes the file under this name.
    private static bool IsFileName(string name)
        => !string.IsNullOrWhiteSpace(name)
            && name is not ("." or "..")
            && name.IndexOfAny(['/', '\\']) < 0
            && !name.Contains("%2F", StringComparison.OrdinalIgnoreCase)
            && !name.Any(char.IsControl)
            && Encoding.UTF8.GetByteCount(name) <= PreviewLimits.MAX_NAME_BYTES;
}
