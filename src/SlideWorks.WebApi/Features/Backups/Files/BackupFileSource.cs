using System.Runtime.CompilerServices;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Features.Backups;

// The uploaded files as a run copies them into its archive. Registered only when they are in a folder or in a database of
// their own (BackupFilesPlace.Archive). A file is read through the blob store, which replaces a file whole, so a copy
// is the old file or the new one and never a mix. A file that is gone by the time it is read, or that can't be read, is
// counted as missing and the backup goes on; the second is logged with its key. A file deleted between the database copy
// and the listing loses nothing: the app deletes an uploaded file only when its row never committed or its upload never
// finished.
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
            logger.LogWarning(exception, "{Key} can't be read, so it is missing from the backup", key);
            return null;
        }
    }
}
