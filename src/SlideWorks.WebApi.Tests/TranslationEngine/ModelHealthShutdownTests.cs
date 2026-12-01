using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// Stopping the poller while a health request is in flight. The request is held, and when it is cancelled it unwinds only
// when the test releases it, as a real connection does when its socket finally closes. StopAsync must cancel it and stay
// incomplete until it has unwound, so the dispose that follows destroys nothing a poll still uses and no poll fails.
[TestFixture]
[CancelAfter(60000)]
public class ModelHealthShutdownTests : ApiTestFixture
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
    public async Task StopAsync_WhenAHealthRequestIsInFlight_ShouldWaitForThePollThenDisposeWithoutAnError()
    {
        var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
        await Bounded.AwaitAsync(_handler.Arrived, "The first health request");

        var stopping = poller.StopAsync(CancellationToken.None);
        await Bounded.AwaitAsync(_handler.Cancelled, "The health request seeing its cancellation");
        stopping.IsCompleted.ShouldBeFalse("StopAsync returned while the poll was still unwinding");
        _handler.ReleaseUnwind();
        await Bounded.AwaitAsync(stopping, "StopAsync after the poll unwound");

        _handler.Unwound.ShouldBeTrue("StopAsync returned while the poll was still running");
        poller.Dispose();
        await Bounded.AwaitAsync(_logs.WhenLogged(line => line.Contains("background poll", StringComparison.Ordinal) && line.Contains("ended", StringComparison.Ordinal)), "The background poll ending");
        _logs.Lines.ShouldNotContain(line => line.Contains("failed", StringComparison.OrdinalIgnoreCase), string.Join("\n", _logs.Lines));
    }
}
