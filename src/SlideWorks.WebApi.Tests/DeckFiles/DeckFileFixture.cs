using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A deck with one slide, and the store as a request would use it: each call in a scope of its own.
public abstract class DeckFileFixture : ApiTestFixture
{
    protected BlobProbe Probe { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        var real = services.Last(d => d.ServiceType == typeof(IBlobStore));
        services.Remove(real);
        services.AddSingleton<IBlobStore>(provider => new ProbeBlobStore((IBlobStore)real.ImplementationFactory!(provider), Probe));
    };

    [TearDown]
    public void UnhookProbe()
    {
        Probe.AfterPut = null;
        Probe.ReadInstead = null;
        Probe.Forget();
    }

    protected async Task<string> DeckWithSlideAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        return deck;
    }

    protected async Task<ReceivedFile> ReceiveAsync(string deck, long length = 10)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await Store(scope).ReceiveAsync(deck, new GeneratedStream(length), CancellationToken.None);
    }

    protected static DeckFileStore Store(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<DeckFileStore>();

    protected static DeckFileActor Sam => new(TestUser.Sam.Name, ActorKind.Person, ActorVia.Web, null);

    protected static DeckFileSave NewFile(string deck, string name)
        => new(deck, Features.DeckFiles.Data.DeckFile.NewId(), true, Sam, null, _ => Task.CompletedTask) { Name = name };

    protected static DeckFileSave NextVersion(string deck, string fileId)
        => new(deck, fileId, false, Sam, null, _ => Task.CompletedTask);

    protected async Task<DeckFileSaved> SaveAsync(DeckFileSave save, ReceivedFile received)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await Store(scope).SaveAsync(save, received, CancellationToken.None);
    }

    protected async Task<DeckFileSaved> AddAsync(string deck, string name) => await SaveAsync(NewFile(deck, name), await ReceiveAsync(deck));

    protected async Task<bool> BlobExistsAsync(string deck, Guid versionId)
        => await Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(DeckFileStore.BlobKeyOf(deck, versionId), CancellationToken.None);

    protected async Task<T> ReadDbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    protected Task<int> RowCountAsync(string deck) => ReadDbAsync(db => db.DeckFiles.CountAsync(f => f.DeckId == deck));
}
