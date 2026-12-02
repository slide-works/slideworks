using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Blobs;

// Runs on its own empty database whatever tier the run is on, as PlatformTests does.
[TestFixture]
public class PostgresBlobStoreTests : BlobStoreContract
{
    private string _database = "";
    private PostgresBlobStore _store = null!;

    protected override IBlobStore Store => _store;

    [OneTimeSetUp]
    public async Task CreateStore()
    {
        _database = TestDb.CreateEmpty();
        var dataSource = NpgsqlDataSource.Create(_database);
        await PostgresBlobSchema.ApplyAsync(dataSource, CancellationToken.None);
        _store = new PostgresBlobStore(dataSource);
    }

    [OneTimeTearDown]
    public async Task DropDatabase()
    {
        await _store.DisposeAsync();
        TestDb.Drop(_database);
    }

    [Test]
    public async Task Get_WhenKeyWasPut_ShouldReturnTheContentType()
    {
        await Store.PutAsync(Key("typed"), new MemoryStream([1]), "image/webp", CancellationToken.None);
        await Store.PutAsync(Key("typed"), new MemoryStream([1, 2]), "image/png", CancellationToken.None);

        var blob = (await Store.GetAsync(Key("typed"), CancellationToken.None)).ShouldNotBeNull();
        await using var content = blob.Content;

        blob.ContentType.ShouldBe("image/png");
    }

    [Test]
    public async Task Put_WhenKeyExists_ShouldKeepTheTableAtOneRow()
    {
        await Store.PutAsync(Key("row"), new MemoryStream([1]), "text/plain", CancellationToken.None);
        await Store.PutAsync(Key("row"), new MemoryStream([1, 2, 3]), "text/plain", CancellationToken.None);

        await using var connection = new NpgsqlConnection(_database);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"SELECT count(*), max(size_bytes) FROM {PostgresBlobSchema.TABLE} WHERE key = @key", connection);
        command.Parameters.AddWithValue("key", Key("row"));
        await using var reader = await command.ExecuteReaderAsync();
        await reader.ReadAsync();

        reader.GetInt64(0).ShouldBe(1);
        reader.GetInt64(1).ShouldBe(3);
    }
}
