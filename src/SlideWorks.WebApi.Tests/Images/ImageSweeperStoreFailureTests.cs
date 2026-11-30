using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Images;

// A blob store can fail with anything (an S3 client throws its own exception types), so one row whose delete fails must not
// stop the sweep: the other rows are still swept and the failed row waits for the next sweep.
[TestFixture]
[CancelAfter(60000)]
public class ImageSweeperStoreFailureTests : ApiTestFixture
{
    private string _failingKey = "";

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.Decorate<IBlobStore>((_, inner) => new DeleteFailsFor(inner, () => _failingKey));

    [Test]
    public async Task Sweep_WhenStoreFailsToDeleteOneFileWithAnUnexpectedException_ShouldStillSweepTheOtherRows()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var stuck = (await ImageSeed.StartAsync(agent, deck)).GetProperty("image").GetString().ShouldNotBeNull();
        var other = (await ImageSeed.StartAsync(agent, deck)).GetProperty("image").GetString().ShouldNotBeNull();
        _failingKey = ImageStore.KeyFor(deck, stuck);

        Clock.Advance(TimeSpan.FromHours(2));
        await Sweeper().SweepAsync(CancellationToken.None);

        (await RowExistsAsync(other)).ShouldBeFalse("the sweep went on past the failing row");
        (await RowExistsAsync(stuck)).ShouldBeTrue("the row stays while its file could not be deleted");

        _failingKey = "";
        await Sweeper().SweepAsync(CancellationToken.None);

        (await RowExistsAsync(stuck)).ShouldBeFalse("the next sweep retried it");
    }

    private ImageSweeper Sweeper() => Factory.Services.GetServices<IHostedService>().OfType<ImageSweeper>().Single();

    private async Task<bool> RowExistsAsync(string imageId)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckImages.AsNoTracking().AnyAsync(i => i.Id == imageId);
    }

    // Throws a type no sweeper catch-list names, for one key.
    private sealed class DeleteFailsFor(IBlobStore inner, Func<string> failing) : IBlobStore
    {
        public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken) => inner.PutAsync(key, content, contentType, cancellationToken);

        public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

        public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

        public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

        public Task DeleteAsync(string key, CancellationToken cancellationToken)
            => key == failing() ? throw new InvalidOperationException("the store is down for this key") : inner.DeleteAsync(key, cancellationToken);
    }
}
