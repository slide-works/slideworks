using System.Runtime.Versioning;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Copying;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Files;

// The file source on a data folder: the package's contract, and what else lies in that folder.
[TestFixture]
[UnsupportedOSPlatform("windows")]
public class BackupFolderFilesTests : BackupFileSourceContract
{
    private string _root = "";
    private IBlobStore _store = null!;
    private BackupFileSource _source = null!;
    private CollectedLogger<BackupFileSource> _log = null!;

    protected override IBackupFileSource Source => _source;

    protected override bool HasVersions => false;

    protected override bool HasDeletes => false;

    protected override string ContentType => FileSystemBlobStore.UNKNOWN_CONTENT_TYPE;

    protected override string OtherContentType => FileSystemBlobStore.UNKNOWN_CONTENT_TYPE;

    protected override string NewKey() => $"images/{Guid.NewGuid():N}/{Guid.NewGuid():N}";

    protected override Task AddAsync(string key, Stream content, string contentType) =>
        _store.PutAsync(key, content, contentType, CancellationToken.None);

    protected override Task ReplaceAsync(string key, Stream content, string contentType) => AddAsync(key, content, contentType);

    protected override Task DeleteAsync(string key) => _store.DeleteAsync(key, CancellationToken.None);

    [SetUp]
    public void CreateSource()
    {
        _root = Directory.CreateDirectory($"/tmp/slideworks-backup-files-{Guid.NewGuid():N}").FullName;
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["SLIDEWORKS_DATA_PATH"] = _root })
            .Build();
        var choice = BlobStoreChoice.From(configuration, _root);
        _store = BlobStoreServices.Create(configuration, choice);
        _log = new CollectedLogger<BackupFileSource>();
        _source = new BackupFileSource(_store, choice, configuration, _log);
    }

    [TearDown]
    public void DeleteFolder() => Directory.Delete(_root, recursive: true);

    [Test]
    public async Task List_WhenTheDataFolderHoldsTheDatabase_ShouldListOnlyUploadedFiles()
    {
        string[] uploads = ["images/deck/one", "templates/template/two", "avatars/user/three", "page-files/four", "deck-files/deck/five"];
        string[] others =
        [
            "slide-works.db", "slide-works.db-wal", "slide-works-keys/key-one.xml", "images/.uploads/half", "images/deck/one.abc.tmp",
            "templates/.uploads/half", "images/.hidden", "previews/deck/shot.png", "picture-drafts/draft/one", "draws/draw/one",
        ];
        foreach (var path in uploads.Concat(others))
        {
            await WriteAsync(path);
        }

        File.CreateSymbolicLink(Full("images/deck/link"), Full("slide-works.db"));
        Directory.CreateSymbolicLink(Full("images/keys"), Full("slide-works-keys"));

        var listed = await KeysAsync();

        listed.ShouldBe(uploads, ignoreOrder: true);
        var warnings = _log.Messages.Items;
        warnings.Count.ShouldBe(2);
        warnings.ShouldContain(line => line.Contains("images/deck/link", StringComparison.Ordinal));
        warnings.ShouldContain(line => line.Contains("images/keys", StringComparison.Ordinal));
    }

    [Test]
    public async Task List_WhenATopFolderIsALink_ShouldLeaveItAndSaySo()
    {
        await WriteAsync("slide-works-keys/key-one.xml");
        await WriteAsync("avatars/user/one");
        Directory.CreateSymbolicLink(Full("images"), Full("slide-works-keys"));

        var listed = await KeysAsync();

        listed.ShouldBe(["avatars/user/one"]);
        _log.Messages.Items.ShouldHaveSingleItem().ShouldContain("images");
    }

    [Test]
    public async Task List_WhenNothingWasUploadedYet_ShouldBeEmpty()
    {
        await WriteAsync("slide-works.db");

        (await KeysAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task List_WhenAFolderCantBeRead_ShouldFail()
    {
        await WriteAsync("images/deck/one");
        File.SetUnixFileMode(Full("images/deck"), UnixFileMode.None);
        try
        {
            var failure = await Should.ThrowAsync<IOException>(KeysAsync);

            failure.Message.ShouldContain("images/deck");
        }
        finally
        {
            File.SetUnixFileMode(Full("images/deck"), UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
    }

    [Test]
    public async Task Open_WhenTheFileIsReplacedWhileItIsRead_ShouldGiveTheOldFileWhole()
    {
        var old = new byte[300_000];
        new Random(1).NextBytes(old);
        await AddAsync("images/deck/one", new MemoryStream(old), ContentType);
        var opened = (await _source.OpenAsync("images/deck/one", CancellationToken.None)).ShouldNotBeNull();
        await using var content = opened.Content;
        using var read = new MemoryStream();
        var start = new byte[1000];
        await content.ReadExactlyAsync(start);
        await read.WriteAsync(start);

        await AddAsync("images/deck/one", new MemoryStream([1, 2, 3]), ContentType);
        await content.CopyToAsync(read);

        read.ToArray().ShouldBe(old);
    }

    [Test]
    public async Task Run_WhenAFileIsDeletedMidway_ShouldSucceedAndCountIt()
    {
        string[] keys = ["images/deck/one", "images/deck/two"];
        string? data = null;
        using var host = new BackupHost(configure: services => services.Decorate<IBlobStore>(
            (_, store) => new DeletingStore(store, opened => File.Delete(Path.Combine(data!, keys.Single(key => key != opened))))));
        data = host.DataPath;
        var blobs = host.Services.GetRequiredService<IBlobStore>();
        foreach (var key in keys)
        {
            await blobs.PutAsync(key, new MemoryStream(Encoding.ASCII.GetBytes(key)), ContentType, CancellationToken.None);
        }

        var run = await host.RunAsync();

        run.Error.ShouldBeNull();
        run.State.ShouldBe(BackupRunState.Succeeded);
        (run.FilesCopied, run.FilesMissing).ShouldBe((1, 1));
    }

    [Test]
    public async Task Run_WhenAFileCantBeRead_ShouldSucceedCountItAndNameIt()
    {
        var log = new CollectedLogger<BackupFileSource>();
        using var host = new BackupHost(configure: services => services.AddSingleton<ILogger<BackupFileSource>>(log));
        var blobs = host.Services.GetRequiredService<IBlobStore>();
        foreach (var key in (string[])["images/deck/one", "images/deck/two"])
        {
            await blobs.PutAsync(key, new MemoryStream(Encoding.ASCII.GetBytes(key)), ContentType, CancellationToken.None);
        }

        File.SetUnixFileMode(Path.Combine(host.DataPath, "images/deck/two"), UnixFileMode.None);

        var run = await host.RunAsync();

        run.Error.ShouldBeNull();
        run.State.ShouldBe(BackupRunState.Succeeded);
        (run.FilesCopied, run.FilesMissing).ShouldBe((1, 1));
        log.Messages.Items.ShouldContain(line => line.Contains("images/deck/two", StringComparison.Ordinal));
    }

    [Test]
    public async Task List_WhenTheStoreRefusesAName_ShouldLeaveItAndSaySo()
    {
        await WriteAsync("images/deck/one");
        await WriteAsync("images/deck/back\\slash");

        var listed = await KeysAsync();

        listed.ShouldBe(["images/deck/one"]);
        _log.Messages.Items.ShouldHaveSingleItem().ShouldContain("images/deck/back\\slash");
    }

    private string Full(string path) => Path.Combine(_root, path);

    private async Task WriteAsync(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Full(path))!);
        await File.WriteAllTextAsync(Full(path), path);
    }

    private async Task<IReadOnlyList<string>> KeysAsync() =>
        await _source.ListAsync(CancellationToken.None).Select(file => file.Key).ToListAsync();

    // Deletes another file just before the first one is read, which is after the folder was listed.
    private sealed class DeletingStore(IBlobStore inner, Action<string> delete) : IBlobStore
    {
        private bool _deleted;

        public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken)
        {
            if (!_deleted)
            {
                _deleted = true;
                delete(key);
            }

            return inner.GetAsync(key, cancellationToken);
        }

        public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken) =>
            inner.PutAsync(key, content, contentType, cancellationToken);

        public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) =>
            inner.OpenAtAsync(key, offset, cancellationToken);

        public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

        public Task DeleteAsync(string key, CancellationToken cancellationToken) => inner.DeleteAsync(key, cancellationToken);
    }
}
