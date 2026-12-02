using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

// What every IPodSignals does on the pod that publishes (C5).
public abstract class PodSignalsContract
{
    protected abstract IPodSignals Signals { get; }

    [Test]
    public async Task Publish_WhenSubscribedOnThisPod_ShouldRunOnce()
    {
        var seen = new List<string>();
        using var subscription = Signals.Subscribe<Greeting>(signal =>
        {
            seen.Add(signal.Text);
            return Task.CompletedTask;
        });

        await Signals.PublishAsync(new Greeting("hello"));

        seen.ShouldBe(["hello"]);
    }

    [Test]
    public async Task Publish_WhenSubscriptionIsDisposed_ShouldNotRunTheHandler()
    {
        var seen = 0;
        Signals.Subscribe<Greeting>(_ =>
        {
            seen++;
            return Task.CompletedTask;
        }).Dispose();

        await Signals.PublishAsync(new Greeting("nobody listens"));

        seen.ShouldBe(0);
    }

    [Test]
    public async Task Publish_WhenAHandlerThrows_ShouldStillRunTheOthers()
    {
        var reached = new TaskCompletionSource();
        using var failing = Signals.Subscribe<Greeting>(_ => throw new InvalidOperationException("a failing handler"));
        using var other = Signals.Subscribe<Greeting>(_ =>
        {
            reached.SetResult();
            return Task.CompletedTask;
        });

        await Signals.PublishAsync(new Greeting("x"));

        await reached.Task.BoundedAsync();

        reached.Task.IsCompletedSuccessfully.ShouldBeTrue();
    }

    public sealed record Greeting(string Text);
}
