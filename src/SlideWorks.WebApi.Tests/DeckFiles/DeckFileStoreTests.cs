using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.DeckFiles;

[TestFixture]
public class DeckFileStoreTests : DeckFileFixture
{
    private readonly LostCommit _commit = new();
    private readonly UnreadableFate _fate = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_commit, _fate));
    };

    [Test]
    public async Task Receive_WhenTheFileIsOverTheLimit_ShouldRefuseAndLeaveNoBlob()
    {
        var deck = await DeckWithSlideAsync();

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(() => ReceiveAsync(deck, DeckFileLimits.BYTES_MAX + 1));

        refused.Error.ShouldBe("file_too_large");
        await ShouldHaveNoBlobAsync();
    }

    [Test]
    public async Task Receive_WhenTheFileIs50Mb_ShouldStoreItWithItsHash()
    {
        var deck = await DeckWithSlideAsync();
        using var expected = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var source = new GeneratedStream(DeckFileLimits.BYTES_MAX);
        var chunk = new byte[GeneratedStream.CHUNK];
        for (var read = await source.ReadAsync(chunk); read > 0; read = await source.ReadAsync(chunk))
        {
            expected.AppendData(chunk, 0, read);
        }

        var received = await ReceiveAsync(deck, DeckFileLimits.BYTES_MAX);

        received.Bytes.ShouldBe(DeckFileLimits.BYTES_MAX);
        received.Sha256.ShouldBe(Convert.ToHexStringLower(expected.GetHashAndReset()));
        await using var stored = await Factory.Services.GetRequiredService<IBlobStore>()
            .OpenAtAsync(DeckFileStore.BlobKeyOf(deck, received.VersionId), 0, CancellationToken.None);
        Convert.ToHexStringLower(await SHA256.HashDataAsync(stored!)).ShouldBe(received.Sha256);
    }

    [Test]
    public async Task Receive_WhenTheFileIsLarge_ShouldNotHoldItInMemory()
    {
        var deck = await DeckWithSlideAsync();
        var source = new GeneratedStream(4 * 1024 * 1024);
        long written = 0;
        long furthestAhead = 0;
        Probe.ReadInstead = async content =>
        {
            var buffer = new byte[GeneratedStream.CHUNK];
            for (var read = await content.ReadAsync(buffer); read > 0; read = await content.ReadAsync(buffer))
            {
                furthestAhead = Math.Max(furthestAhead, source.Given - written);
                written += read;
            }
        };
        await using var scope = Factory.Services.CreateAsyncScope();

        await Store(scope).ReceiveAsync(deck, source, CancellationToken.None);

        written.ShouldBe(4 * 1024 * 1024);
        furthestAhead.ShouldBeInRange(1, 4 * GeneratedStream.CHUNK);
    }

    [Test]
    public async Task Receive_WhenTheBodyBreaksOff_ShouldLeaveNoBlobAndNoRow()
    {
        var deck = await DeckWithSlideAsync();
        await using var scope = Factory.Services.CreateAsyncScope();

        await Should.ThrowAsync<IOException>(
            () => Store(scope).ReceiveAsync(deck, new GeneratedStream(100_000, breaksAfter: 50_000), CancellationToken.None));

        await ShouldHaveNoBlobAsync();
        (await RowCountAsync(deck)).ShouldBe(0);
    }

    [Test]
    public async Task Receive_WhenTheFileIsEmpty_ShouldRefuseAndLeaveNoBlob()
    {
        var deck = await DeckWithSlideAsync();

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(() => ReceiveAsync(deck, 0));

        refused.Error.ShouldBe("file_empty");
        await ShouldHaveNoBlobAsync();
    }

    [Test]
    public async Task Receive_WhenThePutsAnswerIsLost_ShouldDeleteTheBlob()
    {
        var deck = await DeckWithSlideAsync();
        Probe.AfterPut = () => throw new IOException("The put's answer was lost.");

        await Should.ThrowAsync<IOException>(() => ReceiveAsync(deck));

        await ShouldHaveNoBlobAsync();
    }

    [Test]
    public async Task Save_WhenTheRequestIsCancelledAfterTheBytes_ShouldLeaveNoBlob()
    {
        var deck = await DeckWithSlideAsync();
        var received = await ReceiveAsync(deck);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeTrue();
        await using var scope = Factory.Services.CreateAsyncScope();

        await Should.ThrowAsync<OperationCanceledException>(
            () => Store(scope).SaveAsync(NewFile(deck, "a.pdf"), received, new CancellationToken(canceled: true)));

        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
        (await RowCountAsync(deck)).ShouldBe(0);
    }

    [Test]
    public async Task Save_WhenTheCommitsAnswerIsLost_ShouldKeepTheBlob()
    {
        var deck = await DeckWithSlideAsync();
        var received = await ReceiveAsync(deck);
        _commit.Armed = true;

        await Should.ThrowAsync<IOException>(() => SaveAsync(NewFile(deck, "a.pdf"), received));

        (await RowCountAsync(deck)).ShouldBe(1);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeTrue();
    }

    [Test]
    public async Task Save_WhenTheBlobsFateCannotBeRead_ShouldKeepTheBlob()
    {
        var deck = await DeckWithSlideAsync();
        var received = await ReceiveAsync(deck);
        _fate.Armed = true;

        await Should.ThrowAsync<IOException>(() => SaveAsync(NewFile(deck, "a.pdf"), received));

        _fate.LookFailed.ShouldBeTrue();
        // No row was written, so a look that worked would have deleted the blob.
        (await RowCountAsync(deck)).ShouldBe(0);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeTrue();
    }

    [Test]
    public async Task Save_WhenTheRowIsStillBeingCommitted_ShouldWaitForItAndKeepTheBlob()
    {
        var deck = await DeckWithSlideAsync();
        var received = await ReceiveAsync(deck);
        await using var landing = Factory.Services.CreateAsyncScope();
        var db = landing.ServiceProvider.GetRequiredService<AppDbContext>();
        // Stands for a commit whose connection dropped: the deck's lock is held and the row is not visible yet.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockDecksAsync([deck]);
        var file = DeckFile.NewId();
        db.DeckFiles.Add(new DeckFile { Id = file, DeckId = deck, Name = "a.pdf", NameKey = "a.pdf", CurrentVersion = 1 });
        db.DeckFileVersions.Add(new DeckFileVersion
        {
            Id = received.VersionId,
            FileId = file,
            Number = 1,
            Sha256 = received.Sha256,
            Bytes = received.Bytes,
            ActorName = Sam.Name,
        });
        await db.SaveChangesAsync();
        await using var scope = Factory.Services.CreateAsyncScope();

        // A cancelled request fails before it can take the lock, so only the look for the row is left to wait for it.
        var saving = Task.Run(() => Store(scope).SaveAsync(NewFile(deck, "b.pdf"), received, new CancellationToken(canceled: true)));
        await Task.WhenAny(saving, Task.Delay(TimeSpan.FromSeconds(1)));
        await transaction.CommitAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => saving);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeTrue();
    }

    [Test]
    public async Task Save_WhenTheEditorIsRefused_ShouldWriteNothingAndDeleteTheBlob()
    {
        var deck = await DeckWithSlideAsync();
        var received = await ReceiveAsync(deck);
        var save = NewFile(deck, "a.pdf") with { Authorize = _ => throw DeckFileRefusals.NotEditor() };

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(() => SaveAsync(save, received));

        refused.Error.ShouldBe("not_editor");
        (await RowCountAsync(deck)).ShouldBe(0);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
    }

    // The collector is proven by the key the store was given: there was a put to leave something behind.
    private async Task ShouldHaveNoBlobAsync()
    {
        Probe.Keys.Count.ShouldBe(1);
        var blobs = Factory.Services.GetRequiredService<IBlobStore>();
        (await blobs.ExistsAsync(Probe.Keys.Single(), CancellationToken.None)).ShouldBeFalse();
    }
}
