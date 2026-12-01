using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
public class InMemoryLiveStoreTests : LiveStoreContract
{
    private ILiveStore? _store;

    protected override ILiveStore Store => _store!;

    [SetUp]
    public void CreateStore() => _store = new InMemoryLiveStore(Clock);

    protected override Task LetTtlPassAsync(ILiveStore store, string key, TimeSpan ttl)
    {
        Clock.Advance(ttl + TimeSpan.FromSeconds(1));
        return Task.CompletedTask;
    }
}
