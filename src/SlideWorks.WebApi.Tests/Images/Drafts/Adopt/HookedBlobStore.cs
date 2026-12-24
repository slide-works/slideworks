using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// The app's blob store, with a test's action run before each delete.
public sealed class HookedBlobStore(IBlobStore inner, DeleteHook hook) : IBlobStore
{
    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        var size = await inner.PutAsync(key, content, contentType, cancellationToken);
        if (hook.AfterPut is { } after)
        {
            await after(key);
        }

        return size;
    }

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public async Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        if (hook.Before is { } before)
        {
            await before(key);
        }

        await inner.DeleteAsync(key, cancellationToken);
    }
}

public sealed class DeleteHook
{
    public Func<string, Task>? Before { get; set; }

    // Runs once the file is stored: throwing here is a put whose answer was lost.
    public Func<string, Task>? AfterPut { get; set; }
}
