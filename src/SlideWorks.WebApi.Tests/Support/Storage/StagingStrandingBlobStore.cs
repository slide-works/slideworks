using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// An IBlobStore that, once the real put has copied a staging file, swaps that file for a folder of the same name, so the
// uploader's own File.Delete of the staging file fails (UnauthorizedAccessException) after the blob is stored. Everything else
// passes to the real store; it does nothing until Arm. Stranded folders are removed with Clean (call it from the fixture's teardown).
public sealed class StagingStrandingBlobStore(IBlobStore inner) : IBlobStore
{
    private readonly List<string> _stranded = [];
    private int _armed;

    // Off until a test arms it, so the rest of a fixture's tests see a plain store.
    public void Arm(bool armed = true) => Volatile.Write(ref _armed, armed ? 1 : 0);

    public IReadOnlyList<string> Stranded
    {
        get
        {
            lock (_stranded)
            {
                return [.. _stranded];
            }
        }
    }

    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        var stored = await inner.PutAsync(key, content, contentType, cancellationToken);
        if (Volatile.Read(ref _armed) == 1 && content is FileStream staging)
        {
            var path = staging.Name;
            File.Delete(path);
            Directory.CreateDirectory(path);
            await File.WriteAllTextAsync(Path.Combine(path, "keep"), "x", cancellationToken);
            lock (_stranded)
            {
                _stranded.Add(path);
            }
        }
        return stored;
    }

    public void Clean()
    {
        foreach (var path in Stranded)
        {
            if (Directory.Exists(path))
            {
                Directory.Delete(path, recursive: true);
            }
        }
    }

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => inner.DeleteAsync(key, cancellationToken);
}
