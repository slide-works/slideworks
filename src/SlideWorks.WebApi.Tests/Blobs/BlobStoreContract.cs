using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Blobs;

// What every IBlobStore does, whatever it keeps its bytes in (C3). A store's test class inherits this and supplies only the
// store (built once per fixture, cleaned up when the fixture ends); each test works under a key prefix of its own, so
// tests never see one another's blobs.
[TestFixture]
public abstract class BlobStoreContract
{
    private string _prefix = "";

    protected abstract IBlobStore Store { get; }

    [SetUp]
    public void UseOwnPrefix() => _prefix = $"contract/{Guid.NewGuid():N}";

    [Test]
    public async Task Get_WhenKeyWasPut_ShouldReturnTheSameBytes()
    {
        var bytes = Payload(seed: 1, length: 150_000);

        var stored = await Store.PutAsync(Key("images/deck/img"), new MemoryStream(bytes), "image/png", CancellationToken.None);

        stored.ShouldBe(bytes.Length);
        (await Store.ExistsAsync(Key("images/deck/img"), CancellationToken.None)).ShouldBeTrue();
        await using var content = (await Store.GetAsync(Key("images/deck/img"), CancellationToken.None)).ShouldNotBeNull().Content;
        (await ReadAllAsync(content)).ShouldBe(bytes);
    }

    [Test]
    public async Task Get_WhenKeyIsMissing_ShouldReturnNull()
    {
        (await Store.GetAsync(Key("nothing/here"), CancellationToken.None)).ShouldBeNull();
        (await Store.OpenAtAsync(Key("nothing/here"), 3, CancellationToken.None)).ShouldBeNull();
        (await Store.ExistsAsync(Key("nothing/here"), CancellationToken.None)).ShouldBeFalse();
    }

    [Test]
    public async Task Put_WhenKeyExists_ShouldReplaceTheBytes()
    {
        await Store.PutAsync(Key("a"), new MemoryStream(Payload(1, 1_000)), "text/plain", CancellationToken.None);
        var second = Payload(2, 400);

        await Store.PutAsync(Key("a"), new MemoryStream(second), "text/plain", CancellationToken.None);

        await using var content = (await Store.GetAsync(Key("a"), CancellationToken.None)).ShouldNotBeNull().Content;
        (await ReadAllAsync(content)).ShouldBe(second);
    }

    [Test]
    public async Task Put_WhenStreamFailsMidway_ShouldKeepThePreviousBlob()
    {
        var previous = Payload(1, 2_000);
        await Store.PutAsync(Key("a"), new MemoryStream(previous), "text/plain", CancellationToken.None);

        await Should.ThrowAsync<IOException>(async () => await Store.PutAsync(Key("a"), new FailingStream("partial"), "text/plain", CancellationToken.None));
        await Should.ThrowAsync<IOException>(async () => await Store.PutAsync(Key("fresh"), new FailingStream("partial"), "text/plain", CancellationToken.None));

        await using var content = (await Store.GetAsync(Key("a"), CancellationToken.None)).ShouldNotBeNull().Content;
        (await ReadAllAsync(content)).ShouldBe(previous);
        (await Store.ExistsAsync(Key("fresh"), CancellationToken.None)).ShouldBeFalse();
    }

    // Puts replace the blob in a loop while a reader reads it again and again: every read is one put's bytes whole.
    [Test]
    public async Task Get_WhenReadRacesAPut_ShouldReturnOldOrNewWhole()
    {
        var oldBytes = Payload(1, 64_000);
        var newBytes = Payload(2, 64_000);
        await Store.PutAsync(Key("busy"), new MemoryStream(oldBytes), "text/plain", CancellationToken.None);

        var writer = Task.Run(async () =>
        {
            for (var i = 0; i < 100; i++)
            {
                await Store.PutAsync(Key("busy"), new MemoryStream(i % 2 == 0 ? newBytes : oldBytes), "text/plain", CancellationToken.None);
            }
        });
        var reads = new List<byte[]>();
        while (!writer.IsCompleted)
        {
            await using var content = (await Store.GetAsync(Key("busy"), CancellationToken.None)).ShouldNotBeNull().Content;
            reads.Add(await ReadAllAsync(content));
        }

        await writer;
        reads.ShouldAllBe(read => read.SequenceEqual(oldBytes) || read.SequenceEqual(newBytes));
    }

    [Test]
    public async Task OpenAt_WhenOffsetIsInside_ShouldReturnTheRest()
    {
        var bytes = Payload(3, 1_000);
        await Store.PutAsync(Key("video"), new MemoryStream(bytes), "video/mp4", CancellationToken.None);

        await using var rest = (await Store.OpenAtAsync(Key("video"), 400, CancellationToken.None)).ShouldNotBeNull();
        await using var all = (await Store.OpenAtAsync(Key("video"), 0, CancellationToken.None)).ShouldNotBeNull();
        await using var atEnd = (await Store.OpenAtAsync(Key("video"), 1_000, CancellationToken.None)).ShouldNotBeNull();
        await using var pastEnd = (await Store.OpenAtAsync(Key("video"), long.MaxValue - 1, CancellationToken.None)).ShouldNotBeNull();

        (await ReadAllAsync(rest)).ShouldBe(bytes[400..]);
        (await ReadAllAsync(all)).ShouldBe(bytes);
        (await ReadAllAsync(atEnd)).ShouldBeEmpty();
        (await ReadAllAsync(pastEnd)).ShouldBeEmpty();
    }

    [Test]
    public async Task Delete_WhenKeyIsMissing_ShouldNotThrow()
    {
        await Store.PutAsync(Key("kept"), new MemoryStream(Payload(1, 10)), "text/plain", CancellationToken.None);
        await Store.PutAsync(Key("gone"), new MemoryStream(Payload(2, 10)), "text/plain", CancellationToken.None);

        await Should.NotThrowAsync(() => Store.DeleteAsync(Key("never-existed"), CancellationToken.None));
        await Store.DeleteAsync(Key("gone"), CancellationToken.None);
        await Store.DeleteAsync(Key("gone"), CancellationToken.None);

        (await Store.ExistsAsync(Key("gone"), CancellationToken.None)).ShouldBeFalse();
        (await Store.ExistsAsync(Key("kept"), CancellationToken.None)).ShouldBeTrue();
    }

    [TestCase("../outside")]
    [TestCase("images/../../outside")]
    [TestCase("/etc/passwd")]
    [TestCase("")]
    [TestCase("images/a.tmp")]
    public async Task Put_WhenKeyTraversesUp_ShouldRefuse(string key)
    {
        await Should.ThrowAsync<ArgumentException>(async () => await Store.PutAsync(key, new MemoryStream([1]), "text/plain", CancellationToken.None));
        await Should.ThrowAsync<ArgumentException>(async () => await Store.GetAsync(key, CancellationToken.None));
        await Should.ThrowAsync<ArgumentException>(async () => await Store.OpenAtAsync(key, 0, CancellationToken.None));
        await Should.ThrowAsync<ArgumentException>(async () => await Store.ExistsAsync(key, CancellationToken.None));
        await Should.ThrowAsync<ArgumentException>(async () => await Store.DeleteAsync(key, CancellationToken.None));
    }

    protected string Key(string name) => $"{_prefix}/{name}";

    protected static byte[] Payload(int seed, int length)
    {
        var bytes = new byte[length];
        new Random(seed).NextBytes(bytes);
        return bytes;
    }

    protected static async Task<byte[]> ReadAllAsync(Stream stream)
    {
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer);
        return buffer.ToArray();
    }
}
