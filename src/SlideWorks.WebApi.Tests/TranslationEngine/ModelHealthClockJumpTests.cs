using System.Net;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The poller's timer when the clock jumps over many intervals, as it does in every test that steps the clock by days: one
// poll runs, not one for each interval skipped, and the next interval still brings the next poll. Polls run one at a time in
// the order they were asked for, so a PollOnceAsync that has ended means the timer's poll before it has ended too.
[TestFixture]
[CancelAfter(60000)]
public class ModelHealthClockJumpTests : ApiTestFixture
{
    private readonly HealthCounter _health = new();

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _health,
    };

    [OneTimeTearDown]
    public void DisposeHandler() => _health.Dispose();

    [Test]
    public async Task Timer_WhenClockJumpsADay_ShouldPollOnceAndKeepPolling()
    {
        var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
        await poller.PollOnceAsync(CancellationToken.None);
        var before = _health.Checks;

        Clock.Advance(TimeSpan.FromDays(1));
        await poller.PollOnceAsync(CancellationToken.None);

        var afterJump = _health.Checks;
        (afterJump - before).ShouldBe(2, "the timer's one poll and this test's own");

        Clock.Advance(ModelHealthOptions.Interval);
        await poller.PollOnceAsync(CancellationToken.None);

        (_health.Checks - afterJump).ShouldBe(2, "the next interval's poll and this test's own");
    }

    // Answers every model as up and counts the checks of one of them, which is one for each poll.
    private sealed class HealthCounter : HttpMessageHandler
    {
        private int _checks;

        public int Checks => Volatile.Read(ref _checks);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (request.RequestUri!.Host == TranslationTestModels.GEMMA_HOST)
            {
                Interlocked.Increment(ref _checks);
            }
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
        }
    }
}
