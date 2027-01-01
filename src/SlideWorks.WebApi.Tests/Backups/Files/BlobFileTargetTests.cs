using Microsoft.Extensions.Configuration;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Copying;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Files;

// The package's contract for what restore-blobs puts into, on each of the three blob stores.
[TestFixture("folder")]
[TestFixture("postgres")]
[TestFixture("s3")]
public class BlobFileTargetTests(string kind) : BackupFileTargetContract
{
    private readonly Dictionary<string, string?> _settings = [];
    private string _folder = "";
    private BlobFileTarget _target = null!;
    private IBlobStore _reader = null!;

    protected override string ContentType => kind == "folder" ? FileSystemBlobStore.UNKNOWN_CONTENT_TYPE : "text/plain";

    protected override string OtherContentType => kind == "folder" ? FileSystemBlobStore.UNKNOWN_CONTENT_TYPE : "image/png";

    protected override IBackupFileTarget Create() => _target;

    protected override async Task<BackupFileContent?> ReadAsync(IBackupFileTarget target, string key)
    {
        var blob = await _reader.GetAsync(key, CancellationToken.None);
        return blob is null ? null : new BackupFileContent(blob.Content, blob.ContentType);
    }

    [OneTimeSetUp]
    public async Task CreateTarget()
    {
        _folder = Directory.CreateDirectory($"/tmp/slideworks-backup-target-{Guid.NewGuid():N}").FullName;
        _settings["SLIDEWORKS_DATA_PATH"] = _folder;
        if (kind == "postgres")
        {
            // Empty: the target makes the blob table.
            _settings[BlobStoreServices.DB_CONNECTION] = TestDb.CreateEmpty();
        }
        else if (kind == "s3")
        {
            _settings[BlobStoreServices.S3_CONNECTION] = S3Server.ToSetting(await S3Server.NewBucketAsync());
        }

        var configuration = new ConfigurationBuilder().AddInMemoryCollection(_settings).Build();
        _target = new BlobFileTarget(configuration, _folder);
        _reader = BlobStoreServices.Create(configuration, BlobStoreChoice.From(configuration, _folder));
    }

    [OneTimeTearDown]
    public async Task DisposeTarget()
    {
        await _target.DisposeAsync();
        if (_reader is IAsyncDisposable postgres)
        {
            await postgres.DisposeAsync();
        }

        (_reader as IDisposable)?.Dispose();
        if (kind == "postgres")
        {
            TestDb.Drop(_settings[BlobStoreServices.DB_CONNECTION]!);
        }

        Directory.Delete(_folder, recursive: true);
    }
}
