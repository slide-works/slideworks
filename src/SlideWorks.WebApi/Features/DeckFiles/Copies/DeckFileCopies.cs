using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Features.DeckFiles.Copies;

// The copies are in a folder of this process's own under the temp path. <folder>.lock, beside it, is taken before the
// folder is made and held open while the process runs, so a folder whose lock can be taken has no owner and is cleared.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IDeckFileCopies), Factory = typeof(Seam))]
public sealed class DeckFileCopies(IBlobStore blobs, TimeProvider time, ILogger<DeckFileCopies> logger) : IDeckFileCopies, IDisposable
{
    public static readonly TimeSpan UNUSED_LIMIT = TimeSpan.FromHours(1);

    private const string PREFIX = "slideworks-deck-files-";
    private const string LOCK_SUFFIX = ".lock";
    private const int BUFFER_SIZE = 81920;

    private readonly Lock _gate = new();
    private readonly Dictionary<Guid, Copy> _copies = [];
    private readonly CancellationTokenSource _stopping = new();
    private FileStream? _owned;
    private bool _disposed;

    public string Folder { get; } = Path.Combine(Path.GetTempPath(), $"{PREFIX}{Guid.NewGuid():N}");

    public async Task<Stream> OpenAsync(string deckId, Guid versionId, CancellationToken cancellationToken)
    {
        var copy = Take(deckId, versionId);
        try
        {
            await UnlessCancelledAsync(copy.Written, cancellationToken);
            return Read(versionId, copy);
        }
        catch
        {
            Release(copy);
            throw;
        }
    }

    // Deletes the copies nobody has read or waited for in UNUSED_LIMIT, and says how many.
    public int Sweep()
    {
        var deleted = 0;
        lock (_gate)
        {
            foreach (var (versionId, copy) in _copies.ToList())
            {
                if (copy.Users > 0 || !copy.Written.IsCompletedSuccessfully || time.GetElapsedTime(copy.LastUsed) < UNUSED_LIMIT)
                {
                    continue;
                }

                // Under the lock, so nobody is handed a copy that is going.
                if (Attempt(() => Remove(PathOf(versionId))))
                {
                    _copies.Remove(versionId);
                    deleted++;
                }
            }
        }

        return deleted;
    }

    // Deletes the folders of processes that have stopped.
    public void ClearAbandoned()
        => Attempt(() =>
        {
            foreach (var lockPath in Directory.EnumerateFiles(Path.GetTempPath(), $"{PREFIX}*{LOCK_SUFFIX}"))
            {
                FileStream owner;
                try
                {
                    owner = new FileStream(lockPath, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    // Its owner is running, another process has just cleared it, or it is another user's.
                    continue;
                }

                Clear(owner, lockPath);
            }
        });

    public void Dispose()
    {
        lock (_gate)
        {
            if (_disposed)
            {
                return;
            }

            _disposed = true;
            _stopping.Cancel();
            _stopping.Dispose();
            if (_owned is not null)
            {
                Clear(_owned, _owned.Name);
            }
        }
    }

    // The copy of the version, started if there is none, with the caller counted as using it.
    private Copy Take(string deckId, Guid versionId)
    {
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            if (!_copies.TryGetValue(versionId, out var copy))
            {
                Own();
                copy = new Copy();
                var stopping = _stopping.Token;
                var started = copy;
                // On no caller's token: the others wait for it.
                copy.Written = Task.Run(() => WriteAsync(started, deckId, versionId, stopping), CancellationToken.None);
                _copies.Add(versionId, copy);
            }

            copy.Users++;
            return copy;
        }
    }

    private void Release(Copy copy)
    {
        lock (_gate)
        {
            copy.Users--;
            copy.LastUsed = time.GetTimestamp();
        }
    }

    // A finished copy's file can be removed from outside, such as by a temp cleaner. This caller fails, and the copy is
    // forgotten so that the next one copies again.
    private Stream Read(Guid versionId, Copy copy)
    {
        try
        {
            return new Reading(PathOf(versionId), () => Release(copy));
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
        {
            Forget(versionId, copy);
            throw;
        }
    }

    private void Forget(Guid versionId, Copy copy)
    {
        lock (_gate)
        {
            // A newer copy of the version may be there by now.
            if (_copies.TryGetValue(versionId, out var current) && current == copy)
            {
                _copies.Remove(versionId);
            }
        }
    }

    // Writes under another name and renames, so half a copy is never read.
    private async Task WriteAsync(Copy copy, string deckId, Guid versionId, CancellationToken cancellationToken)
    {
        var part = Path.Combine(Folder, $"{Guid.NewGuid():N}.part");
        try
        {
            await using (var content = await blobs.OpenAtAsync(DeckFileStore.BlobKeyOf(deckId, versionId), 0, cancellationToken)
                ?? throw new InvalidOperationException($"Deck file version {versionId} has no blob."))
            {
                // Dispose clears under the same lock, so no folder is made again after it, with no lock file to find it by.
                lock (_gate)
                {
                    ObjectDisposedException.ThrowIf(_disposed, this);
                    CreateFolder();
                }

                await using var file = new FileStream(part, FileMode.CreateNew, FileAccess.Write, FileShare.None, BUFFER_SIZE, FileOptions.Asynchronous);
                await content.CopyToAsync(file, BUFFER_SIZE, cancellationToken);
            }

            File.Move(part, PathOf(versionId), overwrite: true);
            lock (_gate)
            {
                copy.LastUsed = time.GetTimestamp();
            }
        }
        catch
        {
            // Forgotten before the task fails: those already waiting fail with it, and a later caller starts again.
            Forget(versionId, copy);
            Attempt(() => File.Delete(part));
            throw;
        }
    }

    private string PathOf(Guid versionId) => Path.Combine(Folder, versionId.ToString("N"));

    private void Own()
    {
        if (_owned is not null)
        {
            return;
        }

        var lockPath = Folder + LOCK_SUFFIX;
        var owned = new FileStream(lockPath, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None);
        // Outside Windows a file is created and then locked, and another process clearing up can take it in between. It
        // deletes the file while it holds the lock, so a file that is gone was never ours; the next call tries again.
        if (!File.Exists(lockPath))
        {
            owned.Dispose();
            throw new IOException("The lock of the deck file copies was taken as it was made.");
        }

        _owned = owned;
    }

    private void CreateFolder()
    {
        if (OperatingSystem.IsWindows())
        {
            Directory.CreateDirectory(Folder);
        }
        else
        {
            Directory.CreateDirectory(Folder, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
    }

    // Deletes an owned lock's folder, then the lock. A folder that won't go keeps its lock file, for a later start to clear.
    private void Clear(FileStream owner, string lockPath)
    {
        var folder = lockPath[..^LOCK_SUFFIX.Length];
        var gone = false;
        using (owner)
        {
            gone = Attempt(() =>
            {
                if (Directory.Exists(folder))
                {
                    Directory.Delete(folder, recursive: true);
                }
            });
            if (gone && !OperatingSystem.IsWindows())
            {
                Attempt(() => File.Delete(lockPath));
            }
        }

        // Windows deletes no file that is still open.
        if (gone && OperatingSystem.IsWindows())
        {
            Attempt(() => File.Delete(lockPath));
        }
    }

    // A copy whose whole folder was removed from outside is as deleted as one whose file was.
    private static void Remove(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (DirectoryNotFoundException)
        {
            // Nothing is there to delete.
        }
    }

    private bool Attempt(Action delete)
    {
        try
        {
            delete();
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // The message carries a path under the temp folder, made of ids only.
            logger.LogWarning(e, "Could not clear a deck file copy");
            return false;
        }
    }

    private static async Task UnlessCancelledAsync(Task task, CancellationToken cancellationToken)
    {
        var cancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using (cancellationToken.Register(() => cancelled.TrySetCanceled(cancellationToken)))
        {
            await await Task.WhenAny(task, cancelled.Task);
        }
    }

    public sealed class Seam : IComponentFactory<IDeckFileCopies>
    {
        public IDeckFileCopies Build(IComponentResolver c) => c.Resolve<DeckFileCopies>();
    }

    private sealed class Copy
    {
        public Task Written { get; set; } = Task.CompletedTask;

        // Those waiting for it or reading it.
        public int Users { get; set; }

        public long LastUsed { get; set; }
    }

    // Deleting is shared, so a folder can be cleared under a download that is still going. No buffer of its own: whoever
    // sends the file reads it with theirs, and there can be a thousand of these.
    private sealed class Reading(string path, Action done)
        : FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, bufferSize: 0, FileOptions.Asynchronous)
    {
        private Action? _done = done;

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing)
            {
                Interlocked.Exchange(ref _done, null)?.Invoke();
            }
        }
    }
}
