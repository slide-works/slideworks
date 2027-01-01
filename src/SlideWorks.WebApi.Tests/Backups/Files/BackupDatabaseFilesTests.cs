using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Copying;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Files;

// The file source on a blob database of its own, whatever tier the run is on.
[TestFixture]
public class BackupDatabaseFilesTests : BackupFileSourceContract
{
    private string _database = "";
    private PostgresBlobStore _store = null!;
    private BackupFileSource _source = null!;

    protected override IBackupFileSource Source => _source;

    protected override bool HasVersions => false;

    protected override bool HasDeletes => false;

    protected override string NewKey() => $"images/{Guid.NewGuid():N}/{Guid.NewGuid():N}";

    protected override Task AddAsync(string key, Stream content, string contentType) =>
        _store.PutAsync(key, content, contentType, CancellationToken.None);

    protected override Task ReplaceAsync(string key, Stream content, string contentType) => AddAsync(key, content, contentType);

    protected override Task DeleteAsync(string key) => _store.DeleteAsync(key, CancellationToken.None);

    [SetUp]
    public async Task CreateSource()
    {
        _database = TestDb.CreateEmpty();
        var dataSource = NpgsqlDataSource.Create(_database);
        await PostgresBlobSchema.ApplyAsync(dataSource, CancellationToken.None);
        _store = new PostgresBlobStore(dataSource);
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [BlobStoreServices.DB_CONNECTION] = _database })
            .Build();
        _source = new BackupFileSource(
            _store, BlobStoreChoice.From(configuration, "/"), configuration, NullLogger<BackupFileSource>.Instance);
    }

    [TearDown]
    public async Task DropDatabase()
    {
        await _store.DisposeAsync();
        TestDb.Drop(_database);
    }

    // More than two pages, with keys that differ only by case, which the database's order puts side by side.
    [Test]
    public async Task List_WhenThereAreManyPages_ShouldListEveryUploadOnce()
    {
        await using (var connection = new NpgsqlConnection(_database))
        {
            await connection.OpenAsync();
            await using var insert = new NpgsqlCommand(
                $"""
                INSERT INTO {PostgresBlobSchema.TABLE} (key, content_type, bytes, size_bytes, created_at)
                SELECT folder || '/' || letter || n, 'text/plain', ''::bytea, 0, now()
                FROM generate_series(1, 600) AS n, unnest(ARRAY['a', 'A']) AS letter, unnest(ARRAY['images', 'page-files', 'previews']) AS folder
                """,
                connection);
            await insert.ExecuteNonQueryAsync();
        }

        await AddAsync("images/.uploads/half", new MemoryStream([1]), "text/plain");
        var expected = (from folder in new[] { "images", "page-files" }
                        from letter in new[] { "a", "A" }
                        from n in Enumerable.Range(1, 600)
                        select $"{folder}/{letter}{n}").ToList();

        var listed = await _source.ListAsync(CancellationToken.None).Select(file => file.Key).ToListAsync();

        listed.Count.ShouldBe(expected.Count);
        listed.ShouldBe(expected, ignoreOrder: true);
    }
}
