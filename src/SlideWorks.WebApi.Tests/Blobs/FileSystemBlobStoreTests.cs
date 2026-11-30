using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Blobs;

[TestFixture]
public class FileSystemBlobStoreTests : BlobStoreContract
{
    private string _root = "";
    private FileSystemBlobStore _store = null!;

    protected override IBlobStore Store => _store;

    protected override bool KeepsContentType => false;

    [OneTimeSetUp]
    public void CreateStore()
    {
        _root = Path.Combine(Path.GetTempPath(), $"slideworks-blobs-{Guid.NewGuid():N}");
        _store = new FileSystemBlobStore(_root);
    }

    [OneTimeTearDown]
    public void DeleteFolder() => Directory.Delete(_root, recursive: true);

    // The folder of a single-container install from before the blob store holds raw image bytes at images/<deck>/<image>.
    [Test]
    public async Task Get_WhenFileWasWrittenBeforeTheBlobStore_ShouldReturnItsBytes()
    {
        var path = Path.Combine(_root, "images", "deck_old", "img_old");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllBytesAsync(path, [1, 2, 3, 4]);

        await using var content = (await Store.GetAsync("images/deck_old/img_old", CancellationToken.None)).ShouldNotBeNull().Content;

        (await ReadAllAsync(content)).ShouldBe([1, 2, 3, 4]);
    }

    [Test]
    public async Task Put_WhenFinished_ShouldLeaveOnlyTheBlobFile()
    {
        await Store.PutAsync(Key("tidy/blob"), new MemoryStream([9, 9]), "text/plain", CancellationToken.None);

        Directory.GetFiles(Path.Combine(_root, Key("tidy"))).Select(Path.GetFileName).ShouldBe(["blob"]);
    }

    [Test]
    public async Task Put_WhenTheRootEndsInASeparator_ShouldAcceptValidKeys()
    {
        var root = Path.Combine(Path.GetTempPath(), $"slideworks-blobs-{Guid.NewGuid():N}") + Path.DirectorySeparatorChar;
        try
        {
            var store = new FileSystemBlobStore(root);

            await store.PutAsync("images/d/i", new MemoryStream([5]), "image/png", CancellationToken.None);

            (await store.ExistsAsync("images/d/i", CancellationToken.None)).ShouldBeTrue();
            await Should.ThrowAsync<ArgumentException>(() => store.ExistsAsync("../escape", CancellationToken.None));
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }
}
