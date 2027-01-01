using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.DeckFiles;

// Takes in a deck file's bytes and writes them as a version, for people and agents (SW-569 C1). A file is never held in
// memory, and a blob whose rows were not written is deleted.
[RegisterPerRequest]
public class DeckFileStore(AppDbContext db, IBlobStore blobs, DeckFileWrites writes, TimeProvider clock, ILogger<DeckFileStore> logger)
{
    public const string CONTENT_TYPE = "application/octet-stream";

    // The only place the key is built.
    public static string BlobKeyOf(string deckId, Guid versionId) => $"deck-files/{deckId}/{versionId:N}";

    // Streams the body into the blob store. Refuses more than BYTES_MAX and an empty body; on any failure there is no blob.
    // No transaction may be open.
    public async Task<ReceivedFile> ReceiveAsync(string deckId, Stream content, CancellationToken cancellationToken)
    {
        var versionId = Guid.NewGuid();
        var key = BlobKeyOf(deckId, versionId);
        await using var counted = new CountedStream(content);
        try
        {
            await blobs.PutAsync(key, counted, CONTENT_TYPE, cancellationToken);
        }
        catch
        {
            // A store may have kept it although its answer was lost.
            await DeleteBlobAsync(key);
            throw;
        }

        return new ReceivedFile(versionId, counted.Bytes, counted.Sha256());
    }

    // Writes the received bytes as a new file or the next version. Owns the blob from this call on: when the write does
    // not commit, for any reason, the blob is deleted.
    public async Task<DeckFileSaved> SaveAsync(DeckFileSave save, ReceivedFile received, CancellationToken cancellationToken)
    {
        try
        {
            DeckFileSaved? saved = null;
            await writes.RunAsync(
                save.DeckId,
                save.Actor,
                save.Tool,
                async ct =>
                {
                    saved = await WriteAsync(save, received, ct);
                    return save.IsNew ? $"added {saved.Name}" : $"replaced {saved.Name}";
                },
                cancellationToken);
            return saved!;
        }
        catch
        {
            await DropUncommittedAsync(save.DeckId, received.VersionId);
            throw;
        }
    }

    private async Task<DeckFileSaved> WriteAsync(DeckFileSave save, ReceivedFile received, CancellationToken ct)
    {
        await save.Authorize(ct);
        var now = clock.GetUtcNow();
        var file = save.IsNew
            ? null
            : await db.DeckFiles.SingleOrDefaultAsync(f => f.Id == save.FileId && f.DeckId == save.DeckId && f.RemovedAt == null, ct)
                ?? throw DeckFileRefusals.FileNotFound();
        if (save.SlideIds is { } given)
        {
            await SetSlidesAsync(save.DeckId, save.FileId, given, ct);
        }

        var name = save.Name is null && file is not null ? file.Name : await NameAsync(save, ct);
        if (save.Note is { Length: > DeckFileLimits.NOTE_MAX })
        {
            throw DeckFileRefusals.NoteTooLong();
        }

        var number = 1;
        if (file is null)
        {
            if (await db.DeckFiles.CountAsync(f => f.DeckId == save.DeckId && f.RemovedAt == null, ct) >= DeckFileLimits.FILES_MAX)
            {
                throw DeckFileRefusals.Full();
            }

            file = new DeckFile { Id = save.FileId, DeckId = save.DeckId, Name = name, NameKey = DeckFileNames.KeyOf(name), CreatedAt = now };
            db.DeckFiles.Add(file);
        }
        else
        {
            number = await db.DeckFileVersions.Where(v => v.FileId == file.Id).MaxAsync(v => v.Number, ct) + 1;
        }

        file.Name = name;
        file.NameKey = DeckFileNames.KeyOf(name);
        file.CurrentVersion = number;
        file.ToAudience = save.ToAudience ?? file.ToAudience;
        if (save.Note is { } note)
        {
            file.Note = note.Length == 0 ? null : note;
        }

        db.DeckFileVersions.Add(new DeckFileVersion
        {
            Id = received.VersionId,
            FileId = file.Id,
            Number = number,
            Bytes = received.Bytes,
            Sha256 = received.Sha256,
            CreatedAt = now,
            ActorName = save.Actor.Name,
            ActorKind = save.Actor.Kind,
            ActorUserId = save.Actor.UserId,
            Via = save.Actor.Via,
        });
        return new DeckFileSaved(file.Id, name, number);
    }

    private async Task<string> NameAsync(DeckFileSave save, CancellationToken ct)
    {
        var name = DeckFileNames.Check(save.Name);
        var others = await db.DeckFiles.AsNoTracking()
            .Where(f => f.DeckId == save.DeckId && f.RemovedAt == null && f.Id != save.FileId)
            .ToListAsync(ct);
        if (save.KeepBoth)
        {
            return DeckFileNames.FirstFree(name, others.Select(f => f.Name));
        }

        var key = DeckFileNames.KeyOf(name);
        return others.Find(f => f.NameKey == key) is { } taken ? throw DeckFileRefusals.NameTaken(taken.Name, taken.Id) : name;
    }

    private async Task SetSlidesAsync(string deckId, string fileId, IReadOnlyList<Guid> given, CancellationToken ct)
    {
        var wanted = given.Distinct().ToList();
        var live = await db.Slides.CountAsync(s => s.DeckId == deckId && s.DeletedAt == null && wanted.Contains(s.Id), ct);
        if (live != wanted.Count)
        {
            throw DeckFileRefusals.SlideUnknown();
        }

        var links = await db.DeckFileSlides.Where(l => l.FileId == fileId).ToListAsync(ct);
        db.DeckFileSlides.RemoveRange(links.Where(l => !wanted.Contains(l.SlideId)));
        db.DeckFileSlides.AddRange(wanted.Except(links.Select(l => l.SlideId)).Select(id => new DeckFileSlide { FileId = fileId, SlideId = id }));
    }

    // Reads the version row afresh: a commit whose answer was lost has written it, and then its blob stays. That commit
    // may still be landing, so the read takes the deck's lock first, which the write holds until its row can be seen.
    // The write's own transaction is over by now; were it not, beginning another would fail and the blob would stay.
    private async Task DropUncommittedAsync(string deckId, Guid versionId)
    {
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(CancellationToken.None);
            await db.LockDecksAsync([deckId], CancellationToken.None);
            if (await db.DeckFileVersions.AsNoTracking().AnyAsync(v => v.Id == versionId, CancellationToken.None))
            {
                return;
            }
        }
        catch (Exception e)
        {
            logger.LogError(e, "Could not tell whether deck file version {VersionId} was written; its blob is kept", versionId);
            return;
        }

        await DeleteBlobAsync(BlobKeyOf(deckId, versionId));
    }

    // Never throws: the caller is already throwing the error that matters.
    private async Task DeleteBlobAsync(string key)
    {
        try
        {
            await blobs.DeleteAsync(key, CancellationToken.None);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Could not delete the blob {BlobKey}", key);
        }
    }

    // Counts and hashes the bytes as the blob store reads them, and fails the read that takes it over the limit, or that
    // ends an empty body, so that the store saves neither.
    private sealed class CountedStream(Stream inner) : Stream
    {
        private readonly IncrementalHash _hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);

        public long Bytes { get; private set; }

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public string Sha256() => Convert.ToHexStringLower(_hash.GetCurrentHash());

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
            => ReadCountedAsync(buffer, cancellationToken);

        private async ValueTask<int> ReadCountedAsync(Memory<byte> buffer, CancellationToken cancellationToken)
        {
            var read = await inner.ReadAsync(buffer, cancellationToken);
            Take(buffer.Span[..read], buffer.Length);
            return read;
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var read = inner.Read(buffer, offset, count);
            Take(buffer.AsSpan(offset, read), count);
            return read;
        }

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _hash.Dispose();
            }
            base.Dispose(disposing);
        }

        private void Take(ReadOnlySpan<byte> bytes, int asked)
        {
            Bytes += bytes.Length;
            if (Bytes > DeckFileLimits.BYTES_MAX)
            {
                throw DeckFileRefusals.TooLarge();
            }

            if (Bytes == 0 && asked > 0)
            {
                throw DeckFileRefusals.Empty();
            }

            _hash.AppendData(bytes);
        }
    }
}
