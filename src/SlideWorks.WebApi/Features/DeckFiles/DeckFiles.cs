using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// IDeckFiles over the database and the blob store (SW-569 C3). Bytes are written by DeckFileStore and every other change
// goes through DeckFileWrites. Access is checked before anything is read, and again under the deck's lock.
[RegisterPerRequest]
public class DeckFiles(
    AppDbContext db,
    DeckFileAccess access,
    DeckFileStore store,
    DeckFileWrites writes,
    IDeckFileViews views,
    IBlobStore blobs,
    IDisplayDates dates,
    TimeProvider clock) : IDeckFiles
{
    public async Task<DeckFileView> AddAsync(string deckId, string? name, Guid? slideId, bool keepBoth, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
    {
        // Everything that can be refused without the bytes is, before they are read. SaveAsync checks it again.
        await access.RequireEditorAsync(deckId, actor);
        var label = DeckFileNames.Check(name);
        if (!keepBoth)
        {
            await RequireNameFreeAsync(deckId, label, null, cancellationToken);
        }

        if (slideId is { } slide)
        {
            await RequireLiveSlideAsync(deckId, slide, cancellationToken);
        }

        if (await Live(deckId).CountAsync(cancellationToken) >= DeckFileLimits.FILES_MAX)
        {
            throw DeckFileRefusals.Full();
        }

        RequireDeclaredFits(declaredBytes);
        var received = await store.ReceiveAsync(deckId, body, cancellationToken);
        var save = new DeckFileSave(deckId, DeckFile.NewId(), true, DeckFileActor.From(actor), tool, _ => access.RequireEditorAsync(deckId, actor))
        {
            Name = label,
            KeepBoth = keepBoth,
            SlideIds = slideId is { } linked ? [linked] : null,
        };
        var saved = await store.SaveAsync(save, received, cancellationToken);
        return await ViewAsync(deckId, saved.FileId);
    }

    public async Task<DeckFileDetail> GetAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await access.RequireEditorAsync(deckId, actor);
        var file = await ViewAsync(deckId, fileId);
        var versions = await db.DeckFileVersions.AsNoTracking()
            .Where(v => v.FileId == fileId)
            .OrderByDescending(v => v.Number)
            .ToListAsync(cancellationToken);
        return new DeckFileDetail(file, [.. versions.Select(v => new DeckFileVersionView(
            v.Number,
            DeckFileNames.SizeLabel(v.Bytes),
            v.ActorName,
            v.ActorKind,
            v.ActorUserId is not null && v.ActorUserId == actor.PresenterId,
            dates.Ago(v.CreatedAt),
            v.Number == file.Version))]);
    }

    public Task<DeckFileView> ChangeAsync(string deckId, string fileId, string? name, string? note, IReadOnlyList<Guid>? slideIds, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => ChangeFileAsync(deckId, fileId, actor, tool, async (file, ct) =>
        {
            var before = file.Name;
            if (name is not null && name != before)
            {
                var label = DeckFileNames.Check(name);
                await RequireNameFreeAsync(deckId, label, fileId, ct);
                file.Name = label;
                file.NameKey = DeckFileNames.KeyOf(label);
            }

            var slidesChanged = slideIds is not null && await SetSlidesAsync(deckId, fileId, slideIds, ct);
            var noteChanged = note is not null && SetNote(file, note);

            // One entry: a new name says most, then the slides, then the note.
            if (file.Name != before)
            {
                return $"renamed {before} to {file.Name}";
            }

            if (slidesChanged)
            {
                return $"changed the slides of {file.Name}";
            }

            return noteChanged ? $"changed the note on {file.Name}" : null;
        }, cancellationToken);

    public Task<DeckFileView> LinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => ChangeFileAsync(deckId, fileId, actor, tool, async (file, ct) =>
        {
            await RequireLiveSlideAsync(deckId, slideId, ct);
            if (await db.DeckFileSlides.AnyAsync(l => l.FileId == fileId && l.SlideId == slideId, ct))
            {
                return null;
            }

            db.DeckFileSlides.Add(new DeckFileSlide { FileId = fileId, SlideId = slideId });
            return $"changed the slides of {file.Name}";
        }, cancellationToken);

    public Task<DeckFileView> UnlinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => ChangeFileAsync(deckId, fileId, actor, tool, async (file, ct) =>
        {
            await RequireLiveSlideAsync(deckId, slideId, ct);
            if (await db.DeckFileSlides.SingleOrDefaultAsync(l => l.FileId == fileId && l.SlideId == slideId, ct) is not { } link)
            {
                return null;
            }

            db.DeckFileSlides.Remove(link);
            return $"changed the slides of {file.Name}";
        }, cancellationToken);

    public async Task<DeckFileView> ReplaceAsync(string deckId, string fileId, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
    {
        await access.RequireEditorAsync(deckId, actor);
        await RequireLiveFileAsync(deckId, fileId, cancellationToken);
        RequireDeclaredFits(declaredBytes);
        var received = await store.ReceiveAsync(deckId, body, cancellationToken);
        var save = new DeckFileSave(deckId, fileId, false, DeckFileActor.From(actor), tool, _ => access.RequireEditorAsync(deckId, actor));
        await store.SaveAsync(save, received, cancellationToken);
        return await ViewAsync(deckId, fileId);
    }

    public Task<DeckFileView> UseVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => ChangeFileAsync(deckId, fileId, actor, tool, async (file, ct) =>
        {
            await RequireVersionAsync(fileId, number, ct);
            if (file.CurrentVersion == number)
            {
                return null;
            }

            file.CurrentVersion = number;
            return $"went back to version {number} of {file.Name}";
        }, cancellationToken);

    public async Task<DeckFileContent> OpenVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await access.RequireEditorAsync(deckId, actor);
        var file = await RequireLiveFileAsync(deckId, fileId, cancellationToken);
        var version = await RequireVersionAsync(fileId, number, cancellationToken);
        var content = await blobs.OpenAtAsync(DeckFileStore.BlobKeyOf(deckId, version.Id), 0, cancellationToken)
            ?? throw new InvalidOperationException($"Deck file version {version.Id} has no blob.");
        return new DeckFileContent(file.Name, DeckFileStore.CONTENT_TYPE, content);
    }

    public Task RemoveAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => RunAsync(deckId, actor, tool, async ct =>
        {
            var file = await db.DeckFiles.SingleOrDefaultAsync(f => f.Id == fileId && f.DeckId == deckId && f.RemovedAt == null, ct)
                ?? throw DeckFileRefusals.FileNotFound();
            file.RemovedAt = clock.GetUtcNow();
            return $"removed {file.Name}";
        }, cancellationToken);

    public async Task<DeckFileView> RestoreAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
    {
        await RunAsync(deckId, actor, tool, async ct =>
        {
            var file = await db.DeckFiles.SingleOrDefaultAsync(f => f.Id == fileId && f.DeckId == deckId, ct)
                ?? throw DeckFileRefusals.FileNotFound();
            if (file.RemovedAt is null)
            {
                return null;
            }

            var others = await Live(deckId).Select(f => f.Name).ToListAsync(ct);
            if (others.Count >= DeckFileLimits.FILES_MAX)
            {
                throw DeckFileRefusals.Full();
            }

            file.Name = DeckFileNames.FirstFree(file.Name, others);
            file.NameKey = DeckFileNames.KeyOf(file.Name);
            file.RemovedAt = null;
            return $"put {file.Name} back";
        }, cancellationToken);
        return await ViewAsync(deckId, fileId);
    }

    // A change to one live file: change gets it as read under the lock.
    private async Task<DeckFileView> ChangeFileAsync(
        string deckId, string fileId, ICurrentActor actor, string? tool, Func<DeckFile, CancellationToken, Task<string?>> change, CancellationToken cancellationToken)
    {
        await RunAsync(deckId, actor, tool, async ct =>
        {
            var file = await db.DeckFiles.SingleOrDefaultAsync(f => f.Id == fileId && f.DeckId == deckId && f.RemovedAt == null, ct)
                ?? throw DeckFileRefusals.FileNotFound();
            return await change(file, ct);
        }, cancellationToken);
        return await ViewAsync(deckId, fileId);
    }

    // Access before the lock, so that an unknown deck is never locked, and again under it.
    private async Task RunAsync(string deckId, ICurrentActor actor, string? tool, Func<CancellationToken, Task<string?>> change, CancellationToken cancellationToken)
    {
        await access.RequireEditorAsync(deckId, actor);
        await writes.RunAsync(
            deckId,
            DeckFileActor.From(actor),
            tool,
            async ct =>
            {
                await access.RequireEditorAsync(deckId, actor);
                return await change(ct);
            },
            cancellationToken);
    }

    private IQueryable<DeckFile> Live(string deckId) => db.DeckFiles.AsNoTracking().Where(f => f.DeckId == deckId && f.RemovedAt == null);

    private async Task<DeckFileView> ViewAsync(string deckId, string fileId)
        => (await views.ForDeckAsync(deckId)).Items.FirstOrDefault(f => f.Id == fileId) ?? throw DeckFileRefusals.FileNotFound();

    private async Task<DeckFile> RequireLiveFileAsync(string deckId, string fileId, CancellationToken ct)
        => await Live(deckId).SingleOrDefaultAsync(f => f.Id == fileId, ct) ?? throw DeckFileRefusals.FileNotFound();

    private async Task<DeckFileVersion> RequireVersionAsync(string fileId, int number, CancellationToken ct)
        => await db.DeckFileVersions.AsNoTracking().SingleOrDefaultAsync(v => v.FileId == fileId && v.Number == number, ct)
            ?? throw DeckFileRefusals.VersionNotFound();

    private async Task RequireNameFreeAsync(string deckId, string name, string? except, CancellationToken ct)
    {
        var key = DeckFileNames.KeyOf(name);
        if (await Live(deckId).FirstOrDefaultAsync(f => f.NameKey == key && f.Id != except, ct) is { } taken)
        {
            throw DeckFileRefusals.NameTaken(taken.Name, taken.Id);
        }
    }

    private async Task RequireLiveSlideAsync(string deckId, Guid slideId, CancellationToken ct)
    {
        if (!await db.Slides.AnyAsync(s => s.Id == slideId && s.DeckId == deckId && s.DeletedAt == null, ct))
        {
            throw DeckFileRefusals.SlideUnknown();
        }
    }

    // True when the file's live slides are not already these.
    private async Task<bool> SetSlidesAsync(string deckId, string fileId, IReadOnlyList<Guid> given, CancellationToken ct)
    {
        var wanted = given.ToHashSet();
        var live = await db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null).Select(s => s.Id).ToListAsync(ct);
        if (!wanted.IsSubsetOf(live))
        {
            throw DeckFileRefusals.SlideUnknown();
        }

        var links = await db.DeckFileSlides.Where(l => l.FileId == fileId).ToListAsync(ct);
        var linked = links.Select(l => l.SlideId).ToHashSet();
        if (wanted.SetEquals(linked.Intersect(live)))
        {
            return false;
        }

        db.DeckFileSlides.RemoveRange(links.Where(l => !wanted.Contains(l.SlideId)));
        db.DeckFileSlides.AddRange(wanted.Where(id => !linked.Contains(id)).Select(id => new DeckFileSlide { FileId = fileId, SlideId = id }));
        return true;
    }

    // True when the note is not already this one. An empty note clears it.
    private static bool SetNote(DeckFile file, string note)
    {
        if (note.Length > DeckFileLimits.NOTE_MAX)
        {
            throw DeckFileRefusals.NoteTooLong();
        }

        var wanted = note.Length == 0 ? null : note;
        if (file.Note == wanted)
        {
            return false;
        }

        file.Note = wanted;
        return true;
    }

    private static void RequireDeclaredFits(long? declaredBytes)
    {
        if (declaredBytes > DeckFileLimits.BYTES_MAX)
        {
            throw DeckFileRefusals.TooLarge();
        }
    }
}
