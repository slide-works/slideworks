using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Clock;

// The host stopping while an announcement hangs (SW-11 C1): the service alone over one made-up source.
[TestFixture]
[CancelAfter(60000)]
public class RoundAnnouncementStopTests
{
    [Test]
    public async Task Stop_WhenAnAnnouncementHangs_ShouldWaitForItToEnd()
    {
        await using var host = await StartAsync();

        var stop = host.Deadlines.StopAsync(CancellationToken.None);
        await Bounded.AwaitAsync(host.Source.Draining, "The drain");
        var stoppedEarly = stop.IsCompleted;
        host.Source.Release.SetResult();
        await Bounded.AwaitAsync(stop, "The stop");

        stoppedEarly.ShouldBeFalse();
    }

    [Test]
    public async Task Stop_WhenTheHostStopsWaiting_ShouldNotHang()
    {
        await using var host = await StartAsync();
        using var shutdown = new CancellationTokenSource();

        var stop = host.Deadlines.StopAsync(shutdown.Token);
        var stoppedEarly = stop.IsCompleted;
        await shutdown.CancelAsync();
        await Bounded.AwaitAsync(stop, "The stop");
        host.Source.Release.SetResult();

        stoppedEarly.ShouldBeFalse();
    }

    // A running service whose first turn started an announcement that hangs, and has since moved on.
    private static async Task<Host> StartAsync()
    {
        var clock = new FakeTimeProvider();
        var source = new HangingSource(clock);
        var services = new ServiceCollection();
        services.AddSingleton<IRoundDeadlineSource>(source);
        var probe = new TurnProbe();
        services.AddSingleton<IRoundDeadlineSource>(probe);
        var provider = (ServiceProvider)new DefaultServiceProviderFactory().CreateServiceProvider(services);
        var deadlines = new RoundDeadlines(provider.GetRequiredService<IServiceScopeFactory>(), clock, NullLogger<RoundDeadlines>.Instance);
        await deadlines.StartAsync(CancellationToken.None);
        await Bounded.AwaitAsync(source.Told.WhenAsync(told => told.Count == 1), "The announcement");
        clock.Advance(RoundAnnouncements.Wait);
        await probe.TurnAsync(clock.GetUtcNow() - RoundAnnouncements.Wait);
        return new Host(provider, deadlines, source);
    }

    private sealed record Host(ServiceProvider Provider, RoundDeadlines Deadlines, HangingSource Source) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            Source.Release.TrySetResult();
            Deadlines.Dispose();
            await Provider.DisposeAsync();
        }
    }

    // Closes one round at its first turn and never finishes announcing it until released.
    private sealed class HangingSource(TimeProvider clock) : IRoundDeadlineSource, IDrainedOnStop
    {
        private readonly RoundAnnouncements _announcements = new(NullLogger.Instance, clock);
        private readonly TaskCompletionSource _draining = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private Guid[] _due = [Guid.NewGuid()];

        // Completes when the service asks for what is still running.
        public Task Draining => _draining.Task;

        public CollectedItems<Guid> Told { get; } = new();

        public TaskCompletionSource Release { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task<DateTimeOffset?> NextAsync() => Task.FromResult<DateTimeOffset?>(null);

        public Task RunDueAsync(DateTimeOffset now)
            => _announcements.RunAsync(() => Task.FromResult<IReadOnlyCollection<Guid>>(Interlocked.Exchange(ref _due, [])), id =>
            {
                Told.Add(id);
                return Release.Task;
            });

        public Task DrainAsync()
        {
            _draining.TrySetResult();
            return _announcements.DrainAsync();
        }
    }
}
