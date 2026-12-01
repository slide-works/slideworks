using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using System.Text;
using Amazon.S3;
using Amazon.S3.Model;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Blobs;

// What S3BlobStore does on the bucket itself: where objects land, what the object's headers say, what a failed put leaves,
// and the refusal for a bucket that is not there. Run on RustFS (S3Server).
[TestFixture]
public class S3BlobStoreTests
{
    [Test]
    public async Task Put_WhenPrefixed_ShouldStoreTheObjectUnderPrefixAndKey()
    {
        var connection = await S3Server.NewBucketAsync("prod/");
        using var store = new S3BlobStore(connection);

        await store.PutAsync("images/a.txt", new MemoryStream(Encoding.UTF8.GetBytes("hello")), "text/plain", CancellationToken.None);

        using var raw = S3Server.CreateClient(connection);
        (await raw.ListObjectsV2Async(new() { BucketName = connection.Bucket })).S3Objects.Select(o => o.Key).ShouldBe(["prod/images/a.txt"]);
        using var response = await raw.GetObjectAsync(connection.Bucket, "prod/images/a.txt");
        (await new StreamReader(response.ResponseStream).ReadToEndAsync()).ShouldBe("hello");
    }

    [Test]
    public async Task Put_ShouldStoreTheContentTypeOnTheObject()
    {
        var connection = await S3Server.NewBucketAsync();
        using var store = new S3BlobStore(connection);

        await store.PutAsync("a.png", new MemoryStream([1, 2, 3]), "image/png", CancellationToken.None);

        using var raw = S3Server.CreateClient(connection);
        (await raw.GetObjectMetadataAsync(connection.Bucket, "a.png")).Headers.ContentType.ShouldBe("image/png");
        var blob = (await store.GetAsync("a.png", CancellationToken.None)).ShouldNotBeNull();
        await using var content = blob.Content;
        blob.ContentType.ShouldBe("image/png");
    }

    [Test]
    public async Task Put_WhenStreamFails_ShouldNotCreateTheObject()
    {
        var connection = await S3Server.NewBucketAsync();
        using var store = new S3BlobStore(connection);

        await Should.ThrowAsync<IOException>(async () => await store.PutAsync("fresh", new FailingStream("partial"), "text/plain", CancellationToken.None));

        using var raw = S3Server.CreateClient(connection);
        ((await raw.ListObjectsV2Async(new() { BucketName = connection.Bucket })).S3Objects ?? []).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenAnonymous_ShouldSendNoAuthorizationHeader()
    {
        await using var fake = new FakeS3();
        var connection = S3BlobConnection.Parse($"bucket=b;serviceUrl={fake.Url};forcePathStyle=true;anonymous=true");
        using var store = new S3BlobStore(connection);

        await store.PutAsync("a.bin", new MemoryStream([1, 2, 3, 4]), "application/octet-stream", CancellationToken.None);

        fake.Authorizations.ShouldBe([""]);
        fake.Stored.ShouldBe(["PUT /b/a.bin"]);
    }

    [Test]
    public async Task Put_WhenStoreRejectsDefaultChecksums_ShouldStillStore()
    {
        await using var fake = new FakeS3();
        var connection = S3BlobConnection.Parse($"bucket=b;serviceUrl={fake.Url};accessKey=ak;secretKey=sk;forcePathStyle=true");
        using var store = new S3BlobStore(connection);

        long stored = -1;
        try
        {
            stored = await store.PutAsync("a.bin", new MemoryStream([1, 2, 3, 4]), "application/octet-stream", CancellationToken.None);
        }
        catch (AmazonS3Exception)
        {
            // The assertion below says what the fake rejected.
        }

        fake.Rejected.ShouldBeEmpty();
        stored.ShouldBe(4);
        fake.Stored.ShouldBe(["PUT /b/a.bin"]);
    }

    [Test]
    public async Task Get_ShouldGiveALengthAndServeRanges()
    {
        using var store = new S3BlobStore(await S3Server.NewBucketAsync());
        await store.PutAsync("a.bin", new MemoryStream([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), "application/octet-stream", CancellationToken.None);

        var blob = (await store.GetAsync("a.bin", CancellationToken.None)).ShouldNotBeNull();
        await using var content = blob.Content;

        content.CanSeek.ShouldBeTrue();
        content.Length.ShouldBe(10);
        content.Seek(4, SeekOrigin.Begin);
        var rest = new byte[6];
        await content.ReadExactlyAsync(rest);
        rest.ShouldBe([4, 5, 6, 7, 8, 9]);
        Should.Throw<NotSupportedException>(() => content.Seek(0, SeekOrigin.Begin));
    }

    [Test]
    public async Task OpenAt_WhenOffsetIsAtTheEnd_ShouldReturnAnEmptyRestOfAnExistingBlob()
    {
        using var store = new S3BlobStore(await S3Server.NewBucketAsync());
        await store.PutAsync("a.bin", new MemoryStream([1, 2, 3]), "application/octet-stream", CancellationToken.None);

        await using var rest = (await store.OpenAtAsync("a.bin", 3, CancellationToken.None)).ShouldNotBeNull();
        rest.ReadByte().ShouldBe(-1);
        (await store.OpenAtAsync("nothing.bin", 3, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Delete_WhenKeyHoldsABlob_ShouldRemoveItAndBeRepeatable()
    {
        using var store = new S3BlobStore(await S3Server.NewBucketAsync());
        await store.PutAsync("a.bin", new MemoryStream([1]), "application/octet-stream", CancellationToken.None);

        await store.DeleteAsync("a.bin", CancellationToken.None);
        await store.DeleteAsync("a.bin", CancellationToken.None);

        (await store.ExistsAsync("a.bin", CancellationToken.None)).ShouldBeFalse();
    }

    [Test]
    public async Task Store_WhenBucketIsMissing_ShouldFailClearly()
    {
        var real = await S3Server.NewBucketAsync();
        using var store = new S3BlobStore(real with { Bucket = $"{real.Bucket[..30]}-missing" });

        var put = await Should.ThrowAsync<InvalidOperationException>(async () =>
            await store.PutAsync("a.txt", new MemoryStream([1]), "text/plain", CancellationToken.None));
        var get = await Should.ThrowAsync<InvalidOperationException>(async () => await store.GetAsync("a.txt", CancellationToken.None));
        var exists = await Should.ThrowAsync<InvalidOperationException>(async () => await store.ExistsAsync("a.txt", CancellationToken.None));

        foreach (var error in new[] { put, get, exists })
        {
            error.Message.ShouldContain("does not exist");
            error.InnerException.ShouldBeOfType<AmazonS3Exception>();
        }
    }

    [Test]
    public async Task Describe_WhenLogged_ShouldNotContainTheSecretKey()
    {
        var connection = await S3Server.NewBucketAsync();
        using var store = new S3BlobStore(connection);
        var choice = BlobStoreChoice.From(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [BlobStoreServices.S3_CONNECTION] = S3Server.ToSetting(connection),
        }).Build(), "/app");

        string[] logged = [connection.ToString(), store.Connection.ToString(), choice.Description, choice.ToString()];

        foreach (var line in logged)
        {
            line.ShouldNotContain(S3Server.SECRET_KEY);
            line.ShouldContain("secretKey=***");
        }
    }

    // Feature decision D29: the exact refusal line, naming the bucket and never the keys, and nothing written (no migration).
    [Test]
    public async Task Startup_WhenBucketIsMissing_ShouldRefuseWithTheExactLineAndNotMigrate()
    {
        var real = await S3Server.NewBucketAsync();
        var missing = real with { Bucket = $"{real.Bucket[..30]}-missing" };
        var database = TestDb.IsPostgres ? TestDb.CreateEmpty() : null;
        var dbPath = TestAppFactory.NewDatabasePath();
        CapturingLoggerProvider? logs = null;
        try
        {
            var s3 = new Dictionary<string, string?> { [BlobStoreServices.S3_CONNECTION] = S3Server.ToSetting(missing) };
            await using var factory = TestAppFactory.Create(
                dbPath,
                new FakeTimeProvider(),
                s3,
                configureServices: services => logs = CapturingLoggerProvider.Replace<StartupChecks.IRefusals>(services),
                storage: database is null ? null : TestDb.SharedSettings(database, redis: false));

            Should.Throw<Exception>(() => _ = factory.Server);

            logs!.Lines.ShouldBe([$"{typeof(StartupChecks.IRefusals).FullName}: S3 bucket '{missing.Bucket}' from SLIDEWORKS_BLOB_S3_CONNECTION does not exist or cannot be reached."]);
            logs.Lines.Single().ShouldNotContain(S3Server.SECRET_KEY);
            if (database is null)
            {
                File.Exists(dbPath).ShouldBeFalse("a refused start must write nothing");
            }
            else
            {
                await using var connection = new NpgsqlConnection(database);
                await connection.OpenAsync();
                await using var command = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_name = '__EFMigrationsHistory'", connection);
                ((long)(await command.ExecuteScalarAsync())!).ShouldBe(0, "a refused start must not migrate");
            }
        }
        finally
        {
            if (database is not null)
            {
                TestDb.Drop(database);
            }
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Startup_WhenBucketExists_ShouldStart()
    {
        var connection = await S3Server.NewBucketAsync();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using var factory = TestAppFactory.Create(
                dbPath, new FakeTimeProvider(), new Dictionary<string, string?> { [BlobStoreServices.S3_CONNECTION] = S3Server.ToSetting(connection) });

            factory.Services.GetRequiredService<IBlobStore>().ShouldBeOfType<S3BlobStore>();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
