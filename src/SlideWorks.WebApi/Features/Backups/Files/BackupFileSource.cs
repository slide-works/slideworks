using System.Runtime.CompilerServices;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Features.Backups;

// The uploaded files as a run copies them into its archive. Registered only when they are in a folder or in a database of
// their own (BackupFilesPlace.Archive). A file is read through the blob store, which replaces a file whole, so a copy
// is the old file or the new one and never a mix. A file that is gone by the time it is read is counted as missing;
// one that is there and can't be read fails the run.
public sealed class BackupFileSource(
    IBlobStore store, BlobStoreChoice choice, IConfiguration configuration, ILogger<BackupFileSource> logger) : IBackupFileSource
{
    private readonly BlobKeyLister _lister = new(choice, configuration, logger);

    public BackupFileRules Rules { get; } = new(SlideWorksBackups.FilesMode, unreadable: UnreadableFileRule.CountAndContinue);

    public async IAsyncEnumerable<BackupFile> ListAsync([EnumeratorCancellation] CancellationToken cancellationToken)
    {
        await foreach (var key in _lister.ListAsync(cancellationToken))
        {
            yield return new BackupFile(key);
        }
    }

    // Each archive holds the files as they were, so there are no copies to delete.
    public IAsyncEnumerable<string> ListDeletedAsync(CancellationToken cancellationToken) => AsyncEnumerable.Empty<string>();

    public async Task<BackupFileContent?> OpenAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            var blob = await store.GetAsync(key, cancellationToken);
            return blob is null ? null : new BackupFileContent(blob.Content, blob.ContentType);
        }
        catch (UnauthorizedAccessException exception)
        {
            // The run shows an IOException's message, which names the file an admin has to fix.
            throw new IOException($"An uploaded file can't be read: {exception.Message}");
        }
    }
}
