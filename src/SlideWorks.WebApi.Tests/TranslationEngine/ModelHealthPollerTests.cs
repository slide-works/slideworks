using Microsoft.Extensions.Hosting;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The health poller (SW-943 K7) against FakeLlamaServer's /health: a 200 is Up, anything else Down since the first failure.
// The poller also checks once at start, in the background; a poll never overlaps another, so a test scripts the host and
// then awaits PollOnceAsync to see its own answer.
[TestFixture]
[CancelAfter(60000)]
public class ModelHealthPollerTests : ApiTestFixture
{
    private readonly FakeLlamaServer _llama = new();

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    private ModelHealthPoller Poller => Factory.Services.GetRequiredService<ModelHealthPoller>();

    [OneTimeTearDown]
    public void DisposeLlama() => _llama.Dispose();

    [SetUp]
    public void ResetServer() => _llama.Reset();

    [Test]
    public async Task PollOnceAsync_WhenHealthReturns200_ShouldMarkUp()
    {
        await Poller.PollOnceAsync(CancellationToken.None);

        Poller.StatusOf(TranslationTestModels.HY).ShouldBe(new ModelHealthStatus(ModelHealthState.Up, null));
        Poller.StatusOf(TranslationTestModels.GEMMA).ShouldBe(new ModelHealthStatus(ModelHealthState.Up, null));
    }

    [Test]
    public async Task PollOnceAsync_WhenHealthFails_ShouldMarkDownSinceFirstFailure()
    {
        _llama.Down(TranslationTestModels.GEMMA_HOST);
        await Poller.PollOnceAsync(CancellationToken.None);
        var firstFailure = Clock.GetUtcNow();
        Clock.Advance(TimeSpan.FromMinutes(5));

        await Poller.PollOnceAsync(CancellationToken.None);

        Poller.StatusOf(TranslationTestModels.GEMMA).ShouldBe(new ModelHealthStatus(ModelHealthState.Down, firstFailure));
        Poller.StatusOf(TranslationTestModels.HY).State.ShouldBe(ModelHealthState.Up);
    }

    [Test]
    public async Task PollOnceAsync_WhenModelRecovers_ShouldMarkUpWithoutDownSince()
    {
        _llama.Down(TranslationTestModels.GEMMA_HOST);
        await Poller.PollOnceAsync(CancellationToken.None);
        _llama.Answer(TranslationTestModels.GEMMA_HOST, "x", 1, 1);

        await Poller.PollOnceAsync(CancellationToken.None);

        Poller.StatusOf(TranslationTestModels.GEMMA).ShouldBe(new ModelHealthStatus(ModelHealthState.Up, null));
    }

    [Test]
    public void StatusOf_WhenModelNotConfigured_ShouldReportUnknown()
    {
        Poller.StatusOf("never-configured").ShouldBe(new ModelHealthStatus(ModelHealthState.Unknown, null));
    }

    [Test]
    public void Poller_WhenResolved_ShouldBeTheOneInstanceForEverySeam()
    {
        Factory.Services.GetRequiredService<IModelHealth>().ShouldBeSameAs(Poller);
        Factory.Services.GetServices<IHostedService>().OfType<ModelHealthPoller>().ShouldHaveSingleItem().ShouldBeSameAs(Poller);
    }
}
