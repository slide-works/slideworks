using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
[NeedsRedis]
public class RedisLiveStoreTests : LiveStoreContract
{
    private readonly RedisHost _host = new();

    protected override ILiveStore Store => new RedisLiveStore(_host.Calls);

    protected override Task LetTtlPassAsync(ILiveStore store, string key, TimeSpan ttl)
        => Eventually.HoldsAsync(async () => await store.GetAsync<string>(key) is null, "the TTL should have removed the key");

    [OneTimeTearDown]
    public async Task DisposeHost()
    {
        await _host.DisposeAsync();
    }
}
