using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// Stopping the poller while a health request is in flight. The request is held, and when it is cancelled it takes a moment
// to unwind, as a real connection does. StopAsync must cancel it and return only after it has unwound, so the dispose that
// follows destroys nothing a poll still uses and no poll fails on its way out.
[TestFixture]
[CancelAfter(60000)]
public class ModelHealthShutdownTests : ApiTestFixture
{
    private readonly UnwindingHandler _handler = new();
    private CapturingLoggerProvider _logs = null!;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _handler,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services => _logs = CapturingLoggerProvider.Replace<ModelHealthPoller>(services);

    [OneTimeTearDown]
    public void DisposeHandler() => _handler.Dispose();

    [Test]
    public async Task StopAsync_WhenAHealthRequestIsInFlight_ShouldWaitForThePollThenDisposeWithoutAnError()
    {
        var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
        await Bounded.AwaitAsync(_handler.Arrived, "The first health request");

        await poller.StopAsync(CancellationToken.None);

        _handler.Unwound.ShouldBeTrue("StopAsync returned while the poll was still running");
        poller.Dispose();
        await Task.Yield();
        _logs.Lines.ShouldNotContain(line => line.Contains("failed", StringComparison.OrdinalIgnoreCase), string.Join("\n", _logs.Lines));
    }

    [Test]
    public async Task Dispose_WhenAHealthRequestIsInFlightAndStopWasNotCalled_ShouldLeaveThePollItsSemaphoreUntilItEnds()
    {
        var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
        await Bounded.AwaitAsync(_handler.Arrived, "The first health request");

        poller.Dispose();
        await poller.StopAsync(CancellationToken.None);

        _handler.Unwound.ShouldBeTrue("StopAsync returned while the poll was still running");
        _logs.Lines.ShouldNotContain(line => line.Contains("failed", StringComparison.OrdinalIgnoreCase), string.Join("\n", _logs.Lines));
    }

    // Holds every request until its own token is cancelled, then takes real time to finish. Unwound is true once every request has finished.
    private sealed class UnwindingHandler : HttpMessageHandler
    {
        private readonly TaskCompletionSource _arrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _inFlight;

        public Task Arrived => _arrived.Task;

        public bool Unwound => Arrived.IsCompleted && Volatile.Read(ref _inFlight) == 0;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _inFlight);
            _arrived.TrySetResult();
            try
            {
                await Task.Delay(Timeout.Infinite, cancellationToken);
            }
            catch (OperationCanceledException)
            {
                await Task.Delay(TimeSpan.FromMilliseconds(300), CancellationToken.None);
                throw;
            }
            finally
            {
                Interlocked.Decrement(ref _inFlight);
            }
            throw new InvalidOperationException("Unreachable.");
        }
    }
}
