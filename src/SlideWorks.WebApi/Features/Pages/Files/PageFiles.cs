using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Unicode;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Files;

// IPageFiles over the database and the blob store. Who can open an attached file is IPageAccess's rule for its page. A token
// is 256 random bits kept only as its hash, lives 10 minutes, and its row stays when it is spent. A file is read into
// memory, at most one byte over the limit, and its row is written only once all of it has arrived and is stored.
[RegisterPerRequest(For = typeof(IPageFiles))]
public sealed class PageFiles(
    AppDbContext db,
    IPageAccess access,
    IBlobStore blobs,
    IPublicUrls urls,
    IDisplayDates dates,
    TimeProvider clock) : IPageFiles
{
    public const string FILE_NOT_FOUND = "File not found";
    public const string UPLOAD_NOT_FOUND = "Upload not found";
    public const string UPLOAD_ROUTE = "api/page-files/uploads";
    public const string DOWNLOAD_ROUTE = "api/page-files/downloads";

    private const string TEXT_TYPE = "text/plain; charset=utf-8";
    private const string BINARY_TYPE = "application/octet-stream";
    private const string EXPIRES_LABEL = "in 10 minutes";
    private const int TOKEN_MAX_LENGTH = 128;
    private static readonly TimeSpan LINK_LIFETIME = TimeSpan.FromMinutes(10);

    public async Task<IReadOnlyList<PageFileView>> ListAsync(string pageId)
    {
        var files = await db.PageFiles.AsNoTracking()
            .Where(f => f.PageId == pageId && f.DeletedAt == null)
            .OrderBy(f => f.Position)
            .ToListAsync();
        return [.. files.Select(f => PageFileViews.From(f, dates))];
    }

    public async Task<IReadOnlyDictionary<string, PageFileCount>> CountsAsync(IReadOnlyCollection<string> pageIds)
    {
        var rows = await db.PageFiles.AsNoTracking()
            .Where(f => f.PageId != null && pageIds.Contains(f.PageId) && f.DeletedAt == null)
            .Select(f => new { PageId = f.PageId!, f.CreatedAt })
            .ToListAsync();
        var byPage = rows.ToLookup(r => r.PageId, r => r.CreatedAt);
        return pageIds.Distinct().ToDictionary(id => id, id => new PageFileCount(byPage[id].Count(), byPage[id].Any() ? byPage[id].Max() : null));
    }

    public async Task<PageFileView> UploadAsync(ICurrentActor actor, string? name, Stream content, CancellationToken ct)
    {
        var me = actor.PresenterId ?? throw new NotFoundException(FILE_NOT_FOUND);
        var label = PageFileRules.CheckName(name);
        return await StoreAsync(me, label, await NameOfAsync(me, ct), actor.Via, content, ct);
    }

    public async Task<PageFileLink> StartUploadAsync(ICurrentActor actor, string pageId, string? name)
    {
        var page = await access.FindVisibleAsync(actor, pageId) ?? throw new NotFoundException($"No page {pageId}.");
        if (!await access.CanEditAsync(actor, page))
        {
            throw PageRefusals.NotOwner();
        }
        // The link, and the file it makes, are the asker's own: an editor's upload is never recorded as the owner's.
        var me = actor.PresenterId!.Value;
        var label = PageFileRules.CheckName(name);
        var token = SecretTokens.New();
        db.PageFileUploads.Add(new PageFileUpload
        {
            TokenHash = SecretTokens.Hash(token),
            OwnerId = me,
            PageId = page.Id,
            Name = label,
            ChangedByName = await NameOfAsync(me, CancellationToken.None),
            ChangedVia = actor.Via,
            ExpiresAt = clock.GetUtcNow() + LINK_LIFETIME,
        });
        await db.SaveChangesAsync();
        return new PageFileLink($"{urls.Base}/{UPLOAD_ROUTE}/{token}", EXPIRES_LABEL);
    }

    public async Task<PageFileView> CompleteUploadAsync(string token, Stream content, CancellationToken ct)
    {
        var hash = HashOf(token, UPLOAD_NOT_FOUND);
        var now = clock.GetUtcNow();
        var upload = await db.PageFileUploads.AsNoTracking().SingleOrDefaultAsync(u => u.TokenHash == hash && u.UsedAt == null && u.ExpiresAt > now, ct)
            ?? throw new NotFoundException(UPLOAD_NOT_FOUND);
        // Checked again: the share may have ended since the link was made.
        var person = await PersonAsync(upload.OwnerId, ct) ?? throw new NotFoundException(UPLOAD_NOT_FOUND);
        var page = await access.FindVisibleAsync(person, upload.PageId);
        if (page is null || !await access.CanEditAsync(person, page))
        {
            throw new NotFoundException(UPLOAD_NOT_FOUND);
        }
        // Only the first caller with a live token changes the row, before a byte of the body is read.
        var taken = await db.PageFileUploads
            .Where(u => u.TokenHash == hash && u.UsedAt == null && u.ExpiresAt > now)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.UsedAt, now), ct);
        if (taken != 1)
        {
            throw new NotFoundException(UPLOAD_NOT_FOUND);
        }
        return await StoreAsync(upload.OwnerId, upload.Name, upload.ChangedByName, upload.ChangedVia, content, ct);
    }

    public async Task<PageFileContent> OpenAsync(ICurrentActor actor, string fileId, CancellationToken ct)
    {
        var (file, page) = await FindAsync(actor, fileId, ct);
        var content = await blobs.OpenAtAsync(PageFileRules.BlobKeyOf(file.Id), 0, ct)
            ?? throw new InvalidOperationException($"Page file {file.Id} has no blob.");
        return new PageFileContent(PageFileViews.From(file, dates), page, file.ContentType, content);
    }

    public async Task<PageFileLink> StartDownloadAsync(ICurrentActor actor, string fileId)
    {
        var me = actor.PresenterId ?? throw new NotFoundException(FILE_NOT_FOUND);
        var (file, _) = await FindAsync(actor, fileId, CancellationToken.None);
        var token = SecretTokens.New();
        db.PageFileDownloads.Add(new PageFileDownload
        {
            TokenHash = SecretTokens.Hash(token),
            FileId = file.Id,
            PersonId = me,
            ExpiresAt = clock.GetUtcNow() + LINK_LIFETIME,
        });
        await db.SaveChangesAsync();
        return new PageFileLink($"{urls.Base}/{DOWNLOAD_ROUTE}/{token}", EXPIRES_LABEL);
    }

    public async Task<PageFileContent> OpenDownloadAsync(string token, CancellationToken ct)
    {
        var hash = HashOf(token, FILE_NOT_FOUND);
        var now = clock.GetUtcNow();
        var download = await db.PageFileDownloads.AsNoTracking().SingleOrDefaultAsync(d => d.TokenHash == hash && d.ExpiresAt > now, ct)
            ?? throw new NotFoundException(FILE_NOT_FOUND);
        var person = await PersonAsync(download.PersonId, ct) ?? throw new NotFoundException(FILE_NOT_FOUND);
        return await OpenAsync(person, download.FileId, ct);
    }

    // Nobody is signed in on a token request: the person the link was issued for, as the access rules read them (a share is
    // by email), while they are still approved. Else null.
    private async Task<ICurrentActor?> PersonAsync(Guid person, CancellationToken ct)
    {
        var email = await db.Users.AsNoTracking()
            .Where(u => u.Id == person && u.Access == UserAccess.Approved)
            .Select(u => u.Email)
            .SingleOrDefaultAsync(ct);
        return email is null
            ? null
            : new PrincipalActor(new ClaimsPrincipal(new ClaimsIdentity(
                [new Claim(SlideWorksClaims.PRESENTER_ID, person.ToString()), new Claim(SlideWorksClaims.EMAIL, email)])));
    }

    // A live file the actor may open: through its page, or as its uploader while it has none.
    private async Task<(PageFileRecord File, PageRecord? Page)> FindAsync(ICurrentActor actor, string fileId, CancellationToken ct)
    {
        var file = await db.PageFiles.AsNoTracking().SingleOrDefaultAsync(f => f.Id == fileId && f.DeletedAt == null, ct)
            ?? throw new NotFoundException(FILE_NOT_FOUND);
        var page = file.PageId is null ? null : await access.FindVisibleAsync(actor, file.PageId);
        var open = file.PageId is null ? actor.PresenterId == file.OwnerId : page is not null;
        return open ? (file, page) : throw new NotFoundException(FILE_NOT_FOUND);
    }

    // A token of ours is 43 characters; anything much longer is not one, and is not worth hashing.
    private static string HashOf(string token, string notFound)
        => token.Length <= TOKEN_MAX_LENGTH ? SecretTokens.Hash(token) : throw new NotFoundException(notFound);

    private async Task<string> NameOfAsync(Guid person, CancellationToken ct)
        => await db.Users.AsNoTracking().Where(u => u.Id == person).Select(u => u.Name).SingleAsync(ct);

    private async Task<PageFileView> StoreAsync(Guid owner, string name, string changedByName, ActorVia via, Stream content, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await content.ReadAsync(chunk, ct)) > 0)
        {
            if (buffer.Length + read > PageLimits.FILE_BYTES_MAX)
            {
                throw PageFileRules.TooLarge();
            }
            await buffer.WriteAsync(chunk.AsMemory(0, read), ct);
        }
        var bytes = buffer.ToArray();
        var isText = Utf8.IsValid(bytes) && !bytes.Contains((byte)0);
        var file = new PageFileRecord
        {
            Id = PageFileRecord.ID_PREFIX + DeckIds.New(),
            OwnerId = owner,
            Name = name,
            Bytes = bytes.Length,
            Sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes)),
            IsText = isText,
            ContentType = isText ? TEXT_TYPE : BINARY_TYPE,
            CreatedAt = clock.GetUtcNow(),
            ChangedByName = changedByName,
            ChangedVia = via,
        };
        buffer.Position = 0;
        await blobs.PutAsync(PageFileRules.BlobKeyOf(file.Id), buffer, file.ContentType, ct);
        db.PageFiles.Add(file);
        await db.SaveChangesAsync(ct);
        return PageFileViews.From(file, dates);
    }
}
