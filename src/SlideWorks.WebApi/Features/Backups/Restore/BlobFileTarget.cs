using Npgsql;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;

namespace SlideWorks.WebApi.Features.Backups;

// Where restore-blobs puts the files: the blob store the app's own settings choose, opened from configuration alone
// because the app never starts. What it throws for a bad setting names the setting and never its value.
public sealed class BlobFileTarget : IBackupFileTarget, IAsyncDisposable
{
    private readonly IBlobStore _store;

    // Set when the files are in Postgres, where the table may not be there yet: the app creates it when it starts.
    private readonly string? _database;
    private bool _tableReady;

    public BlobFileTarget(IConfiguration configuration, string contentRootPath)
    {
        try
        {
            var choice = BlobStoreChoice.From(configuration, contentRootPath);
            Choice = choice;
            _store = BlobStoreServices.Create(configuration, choice);
            _database = choice.Kind == BlobStoreKind.Postgres ? configuration[BlobStoreServices.DB_CONNECTION] : null;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            throw new InvalidOperationException($"The folder that {ImageStore.DATA_PATH_SETTING} names can't be created or opened.");
        }
        catch (ArgumentException)
        {
            // Npgsql's own message can repeat a part of the connection string. S3's parser throws FormatException.
            throw new InvalidOperationException($"{BlobStoreServices.DB_CONNECTION} is not a valid connection string.");
        }
    }

    public BlobStoreChoice Choice { get; }

    public async Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
    {
        await EnsureTableAsync(cancellationToken);
        return await _store.ExistsAsync(key, cancellationToken);
    }

    public async Task PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        await EnsureTableAsync(cancellationToken);
        await _store.PutAsync(key, content, contentType, cancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        if (_store is IAsyncDisposable asyncStore)
        {
            await asyncStore.DisposeAsync();
        }
        else if (_store is IDisposable disposableStore)
        {
            disposableStore.Dispose();
        }
    }

    private async Task EnsureTableAsync(CancellationToken cancellationToken)
    {
        if (_database is null || _tableReady)
        {
            return;
        }

        await using var dataSource = NpgsqlDataSource.Create(_database);
        await PostgresBlobSchema.ApplyAsync(dataSource, cancellationToken);
        _tableReady = true;
    }
}
