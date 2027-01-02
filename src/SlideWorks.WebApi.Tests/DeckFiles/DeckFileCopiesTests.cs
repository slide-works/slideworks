using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Copies;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.DeckFiles;

[TestFixture]
public class DeckFileCopiesTests
{
    private const string DECK = "deck-1";
    private static readonly byte[] BYTES = Encoding.UTF8.GetBytes("the whole handout");

    private CopySourceBlobStore _blobs = null!;
    private DeckFileCopies _copies = null!;

    [SetUp]
    public void Create()
    {
        _blobs = new CopySourceBlobStore();
        _copies = new DeckFileCopies(_blobs, new FakeTimeProvider(), NullLogger<DeckFileCopies>.Instance);
    }

    [TearDown]
    public void Dispose()
    {
        _blobs.Gate.Release();
        _copies.Dispose();
    }

    [Test]
    public async Task Open_WhenManyAskAtOnce_ShouldReadTheBlobOnce()
    {
        var version = _blobs.Add(DECK, BYTES);
        _blobs.Gate.Arm(DeckFileStore.BlobKeyOf(DECK, version));

        var asked = Enumerable.Range(0, 200).Select(_ => OpenAsync(version)).ToList();
        await _blobs.Gate.EnteredAsync();
        _blobs.Gate.Release();
        var streams = await Task.WhenAll(asked);

        foreach (var stream in streams)
        {
            await using (stream)
            {
                stream.CanSeek.ShouldBeTrue();
                (await ReadAsync(stream)).ShouldBe(BYTES);
            }
        }
        _blobs.Opened.ShouldBe(1);
    }

    [Test]
    public async Task Open_WhenTwoHundredReadSlowlyOnPostgres_ShouldHoldNoConnection()
    {
        var database = TestDb.CreateEmpty();
        var connection = new NpgsqlConnectionStringBuilder(database) { MaxPoolSize = 5, Timeout = 5 }.ConnectionString;
        var streams = new List<Stream>();
        try
        {
            var dataSource = NpgsqlDataSource.Create(connection);
            await PostgresBlobSchema.ApplyAsync(dataSource, CancellationToken.None);
            await using var store = new PostgresBlobStore(dataSource);
            using var copies = new DeckFileCopies(store, TimeProvider.System, NullLogger<DeckFileCopies>.Instance);
            // Five copies on a pool of five: a copy that kept its connection would leave none.
            var versions = Enumerable.Range(0, 5).Select(_ => Guid.NewGuid()).ToList();
            foreach (var version in versions)
            {
                await store.PutAsync(DeckFileStore.BlobKeyOf(DECK, version), new GeneratedStream(1024 * 1024), DeckFileStore.CONTENT_TYPE, CancellationToken.None);
            }

            streams.AddRange(await Task.WhenAll(Enumerable.Range(0, 200).Select(reader => copies.OpenAsync(DECK, versions[reader % versions.Count], CancellationToken.None))));
            foreach (var stream in streams)
            {
                // Each has its first byte and no more, as a slow phone does.
                stream.ReadByte().ShouldBe(GeneratedStream.At(0));
            }

            (await store.ExistsAsync(DeckFileStore.BlobKeyOf(DECK, versions[0]), CancellationToken.None)).ShouldBeTrue();
        }
        finally
        {
            foreach (var stream in streams)
            {
                await stream.DisposeAsync();
            }
            TestDb.Drop(connection);
        }
    }

    [Test]
    public async Task Open_WhenTheFirstCopyFails_ShouldTryAgain()
    {
        var version = _blobs.Add(DECK, BYTES);
        _blobs.NextRead = () => new GeneratedStream(10_000, breaksAfter: GeneratedStream.CHUNK);

        await Should.ThrowAsync<IOException>(() => OpenAsync(version));
        Directory.GetFiles(_copies.Folder).ShouldBeEmpty();

        await using var stream = await OpenAsync(version);
        (await ReadAsync(stream)).ShouldBe(BYTES);
        _blobs.Opened.ShouldBe(2);
    }

    [Test]
    public async Task Open_WhenTheBlobIsMissing_ShouldFailEveryWaiterAndLeaveNothing()
    {
        var version = Guid.NewGuid();
        _blobs.Gate.Arm(DeckFileStore.BlobKeyOf(DECK, version));

        var asked = Enumerable.Range(0, 5).Select(_ => OpenAsync(version)).ToList();
        await _blobs.Gate.EnteredAsync();
        _blobs.Gate.Release();

        foreach (var waiting in asked)
        {
            (await Should.ThrowAsync<InvalidOperationException>(() => waiting)).Message.ShouldContain("has no blob");
        }
        _blobs.Opened.ShouldBe(1);
        Directory.Exists(_copies.Folder).ShouldBeFalse();
        await Should.ThrowAsync<InvalidOperationException>(() => OpenAsync(version));
        _blobs.Opened.ShouldBe(2);
    }

    [Test]
    public async Task Open_WhenTheFirstCallerGoesAway_ShouldStillServeTheOthers()
    {
        var version = _blobs.Add(DECK, BYTES);
        _blobs.Gate.Arm(DeckFileStore.BlobKeyOf(DECK, version));
        using var gone = new CancellationTokenSource();

        var first = _copies.OpenAsync(DECK, version, gone.Token);
        await _blobs.Gate.EnteredAsync();
        var second = OpenAsync(version);
        await gone.CancelAsync();
        await Should.ThrowAsync<OperationCanceledException>(() => first);
        second.IsCompleted.ShouldBeFalse();
        _blobs.Gate.Release();

        await using var stream = await second;
        (await ReadAsync(stream)).ShouldBe(BYTES);
        _blobs.Opened.ShouldBe(1);
    }

    [Test]
    public async Task Dispose_WhenACopyIsBeingRead_ShouldLeaveItReadableAndRemoveTheFolder()
    {
        var version = _blobs.Add(DECK, BYTES);
        await using var stream = await OpenAsync(version);
        File.Exists(_copies.Folder + ".lock").ShouldBeTrue();

        _copies.Dispose();

        Directory.Exists(_copies.Folder).ShouldBeFalse();
        File.Exists(_copies.Folder + ".lock").ShouldBeFalse();
        (await ReadAsync(stream)).ShouldBe(BYTES);
    }

    [Test]
    public async Task Dispose_WhenACopyIsStillStarting_ShouldNotMakeTheFolderAgain()
    {
        var version = _blobs.Add(DECK, BYTES);
        _blobs.Gate.Arm(DeckFileStore.BlobKeyOf(DECK, version));
        var waiting = OpenAsync(version);
        await _blobs.Gate.EnteredAsync();

        _copies.Dispose();
        _blobs.Gate.Release();
        await Task.WhenAny(waiting);

        Directory.Exists(_copies.Folder).ShouldBeFalse();
        await Should.ThrowAsync<ObjectDisposedException>(() => waiting);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Open_WhenTheCopyWasRemovedFromOutside_ShouldFailOnceAndThenCopyAgain(bool wholeFolder)
    {
        var version = _blobs.Add(DECK, BYTES);
        await (await OpenAsync(version)).DisposeAsync();
        if (wholeFolder)
        {
            Directory.Delete(_copies.Folder, recursive: true);
        }
        else
        {
            File.Delete(Directory.GetFiles(_copies.Folder).ShouldHaveSingleItem());
        }

        await Should.ThrowAsync<IOException>(() => OpenAsync(version));
        _blobs.Opened.ShouldBe(1);

        await using var stream = await OpenAsync(version);
        (await ReadAsync(stream)).ShouldBe(BYTES);
        _blobs.Opened.ShouldBe(2);
    }

    private Task<Stream> OpenAsync(Guid version) => _copies.OpenAsync(DECK, version, CancellationToken.None);

    private static async Task<byte[]> ReadAsync(Stream stream)
    {
        using var read = new MemoryStream();
        await stream.CopyToAsync(read);
        return read.ToArray();
    }

    // The app's own registration, over its own blob store.
    [TestFixture]
    public class InTheApp : ApiTestFixture
    {
        [Test]
        public async Task Open_WhenTheVersionWasStored_ShouldGiveItsBytes()
        {
            await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
            var deck = await DeckSeed.CreateDeckAsync(agent);
            var seeded = await DeckFileSeed.AddAsync(Factory, deck, versions: [BYTES]);

            var copies = Factory.Services.GetRequiredService<IDeckFileCopies>();
            await using var stream = await copies.OpenAsync(deck, seeded.VersionIds[0], CancellationToken.None);

            (await ReadAsync(stream)).ShouldBe(BYTES);
            copies.ShouldBeSameAs(Factory.Services.GetRequiredService<DeckFileCopies>());
        }
    }
}
