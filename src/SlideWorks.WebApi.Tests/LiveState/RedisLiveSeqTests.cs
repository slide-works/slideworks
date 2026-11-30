using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
[NeedsRedis]
public class RedisLiveSeqTests : LiveSeqContract
{
    private readonly RedisHost _host = new();

    protected override ILiveSeq Seq => new RedisLiveSeq(_host.Calls, Clock);

    [OneTimeTearDown]
    public async Task DisposeHost()
    {
        await _host.DisposeAsync();
    }
}
