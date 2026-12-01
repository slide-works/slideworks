using System.Data.Common;
using System.Net;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Images;

// A commit that throws is ambiguous: the database may have committed before the failure, so the row may refer to the blob
// already in the store. The upload fails, but its blob is kept; deleting it could leave a completed image broken. Two cases:
// the failure before the commit reaches the database (the blob stays for reconciliation), and the lost acknowledgement after a
// real commit (TransactionCommittedAsync throws): the row, the blob and the GET all survive, so the image is complete.
[TestFixture]
[CancelAfter(30000)]
public class ImageCommitFailureTests : ApiTestFixture
{
    private readonly FailingCommit _commit = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_commit));

    [Test]
    public async Task Complete_WhenTheCommitThrows_ShouldKeepTheBlob()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var started = await ImageSeed.StartAsync(agent, deck);
        var image = started.GetProperty("image").GetString().ShouldNotBeNull();
        _commit.Arm(afterCommit: false);

        using var response = await ImageSeed.PutAsync(Factory, started.GetProperty("uploadUrl").GetString()!, ImageSeed.Bytes("image/png"));

        response.IsSuccessStatusCode.ShouldBeFalse();
        var blobs = Factory.Services.GetRequiredService<IBlobStore>();
        (await blobs.ExistsAsync($"images/{deck}/{image}", CancellationToken.None)).ShouldBeTrue("the blob stays for reconciliation");
    }

    [Test]
    public async Task Complete_WhenTheCommitIsAcknowledgedLost_ShouldKeepTheRowTheBlobAndTheImage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var started = await ImageSeed.StartAsync(agent, deck);
        var image = started.GetProperty("image").GetString().ShouldNotBeNull();
        var bytes = ImageSeed.Bytes("image/png");
        _commit.Arm(afterCommit: true);

        using var response = await ImageSeed.PutAsync(Factory, started.GetProperty("uploadUrl").GetString()!, bytes);

        response.IsSuccessStatusCode.ShouldBeFalse("the caller saw the failure");
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckImages.AsNoTracking().SingleAsync(i => i.Id == image);
            row.UploadedAt.ShouldNotBeNull("the commit really happened");
        }
        (await Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync($"images/{deck}/{image}", CancellationToken.None)).ShouldBeTrue();
        (await Client.GetByteArrayAsync($"/api/images/{image}")).ShouldBe(bytes);
    }

    private sealed class FailingCommit : DbTransactionInterceptor
    {
        private int _armed;

        private bool _afterCommit;

        // afterCommit false throws before the commit reaches the database; true throws once it has committed.
        public void Arm(bool afterCommit)
        {
            _afterCommit = afterCommit;
            Volatile.Write(ref _armed, 1);
        }

        public override ValueTask<InterceptionResult> TransactionCommittingAsync(
            DbTransaction transaction,
            TransactionEventData eventData,
            InterceptionResult result,
            CancellationToken cancellationToken = default)
            => !_afterCommit && Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new IOException("The commit failed before it reached the database.")
                : base.TransactionCommittingAsync(transaction, eventData, result, cancellationToken);

        public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
            => _afterCommit && Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new IOException("The commit's acknowledgement was lost.")
                : base.TransactionCommittedAsync(transaction, eventData, cancellationToken);
    }
}
