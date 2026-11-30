using System.Data.Common;
using System.Net;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Images;

// A commit that throws is ambiguous: the database may have committed before the failure, so the row may refer to the blob
// already in the store. The upload fails, but its blob is kept; deleting it could leave a completed image broken.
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
        _commit.Arm();

        using var response = await ImageSeed.PutAsync(Factory, started.GetProperty("uploadUrl").GetString()!, ImageSeed.Bytes("image/png"));

        response.IsSuccessStatusCode.ShouldBeFalse();
        var blobs = Factory.Services.GetRequiredService<IBlobStore>();
        (await blobs.ExistsAsync($"images/{deck}/{image}", CancellationToken.None)).ShouldBeTrue("the blob stays for reconciliation");
    }

    private sealed class FailingCommit : DbTransactionInterceptor
    {
        private int _armed;

        public void Arm() => Volatile.Write(ref _armed, 1);

        public override ValueTask<InterceptionResult> TransactionCommittingAsync(
            DbTransaction transaction,
            TransactionEventData eventData,
            InterceptionResult result,
            CancellationToken cancellationToken = default)
            => Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new IOException("The commit's acknowledgement was lost.")
                : base.TransactionCommittingAsync(transaction, eventData, result, cancellationToken);
    }
}
