using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// Disposing the poller, without StopAsync first, while a health request is in flight: the poll keeps its semaphore until it
// ends, and a StopAsync after the dispose still waits for it. A fixture of its own so the host and its poller are this test's.
[TestFixture]
[CancelAfter(60000)]
public class ModelHealthDisposeTests : ApiTestFixture
{
    private readonly UnwindingHealthHandler _handler = new();
    private CapturingLoggerProvider _logs = null!;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _handler,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services => _logs = CapturingLoggerProvider.Replace<ModelHealthPoller>(services);

    // Releases the gate first, so a test that failed before ReleaseUnwind cannot hang the fixture's shutdown.
    [OneTimeTearDown]
    public void DisposeHandler()
    {
        _handler.ReleaseUnwind();
        _handler.Dispose();
    }

    [Test]
    public async Task Dispose_WhenAHealthRequestIsInFlightAndStopWasNotCalled_ShouldLeaveThePollItsSemaphoreUntilItEnds()
    {
        var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
        await Bounded.AwaitAsync(_handler.Arrived, "The first health request");

        poller.Dispose();
        var stopping = poller.StopAsync(CancellationToken.None);
        await Bounded.AwaitAsync(_handler.Cancelled, "The health request seeing its cancellation");
        stopping.IsCompleted.ShouldBeFalse("StopAsync returned while the poll was still unwinding");
        _handler.ReleaseUnwind();
        await Bounded.AwaitAsync(stopping, "StopAsync after the poll unwound");

        _handler.Unwound.ShouldBeTrue("StopAsync returned while the poll was still running");
        await Bounded.AwaitAsync(_logs.WhenLogged(line => line.Contains("background poll", StringComparison.Ordinal) && line.Contains("ended", StringComparison.Ordinal)), "The background poll ending");
        _logs.Lines.ShouldNotContain(line => line.Contains("failed", StringComparison.OrdinalIgnoreCase), string.Join("\n", _logs.Lines));
    }
}
