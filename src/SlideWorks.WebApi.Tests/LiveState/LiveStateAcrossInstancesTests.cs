using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveState;

// The primitives as two pods use them: hosts A and B on one Redis prefix (TwoInstances runs on Postgres and Redis whatever
// tier the run is on). Locks use short timings, swapped in as a service.
[TestFixture]
[CancelAfter(120000)]
public class LiveStateAcrossInstancesTests
{
    private static readonly LiveLockTiming TIMING = new(TimeSpan.FromSeconds(2), TimeSpan.FromMilliseconds(500), TimeSpan.FromSeconds(1));

    private static readonly LiveLockTiming DIES = new(TimeSpan.FromSeconds(1), TimeSpan.FromMilliseconds(300), TimeSpan.FromSeconds(8));

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public async Task Lock_WhenHeldOnInstanceA_ShouldBlockInstanceB()
    {
        await using var pods = await StartAsync();
        var name = $"test:{Guid.NewGuid():N}";
        var held = await pods.A.Services.GetRequiredService<ILiveLocks>().AcquireAsync(name);
        var onB = pods.B.Services.GetRequiredService<ILiveLocks>();

        await Should.ThrowAsync<LiveUnavailableException>(() => onB.AcquireAsync(name));
        await held.DisposeAsync();

        await using var taken = await onB.AcquireAsync(name).BoundedAsync();

        taken.ShouldNotBeNull();
    }

    [Test]
    [NeedsRedis]
    public async Task Store_WhenBothInstancesSetIfAbsent_ShouldLetExactlyOneWin()
    {
        await using var pods = await StartAsync();
        var key = $"test:{Guid.NewGuid():N}";
        var start = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var racers = new[] { pods.A, pods.B }.SelectMany(instance => Enumerable.Range(0, 4).Select(i => Task.Run(async () =>
        {
            var store = instance.Services.GetRequiredService<ILiveStore>();
            await start.Task;
            return await store.SetIfAbsentAsync(key, $"writer-{i}", TimeSpan.FromMinutes(1));
        }))).ToList();

        start.SetResult();
        var results = await Task.WhenAll(racers).BoundedAsync();

        results.Count(won => won).ShouldBe(1);
    }

    [Test]
    public async Task Seq_WhenNextOnBothInstances_ShouldNeverRepeat()
    {
        await using var pods = await StartAsync();
        var scope = $"test-{Guid.NewGuid():N}";

        var values = await Task.WhenAll(new[] { pods.A, pods.B }.SelectMany(instance => Enumerable.Range(0, 4).Select(_ => Task.Run(async () =>
        {
            var seq = instance.Services.GetRequiredService<ILiveSeq>();
            var seen = new List<long>();
            for (var i = 0; i < 50; i++)
            {
                seen.Add(await seq.NextAsync(scope));
            }
            return seen;
        }))));

        var all = values.SelectMany(v => v).ToList();
        all.Distinct().Count().ShouldBe(all.Count);
        values.ShouldAllBe(seen => seen.Zip(seen.Skip(1)).All(pair => pair.Second > pair.First));
    }

    [Test]
    public async Task Signal_WhenPublishedOnInstanceA_ShouldRunOnInstanceB()
    {
        await using var pods = await StartAsync();
        var onA = new List<string>();
        var heardOnB = new TaskCompletionSource<string>();
        using var a = pods.A.Services.GetRequiredService<IPodSignals>().Subscribe<Hello>(signal =>
        {
            onA.Add(signal.Text);
            return Task.CompletedTask;
        });
        using var b = pods.B.Services.GetRequiredService<IPodSignals>().Subscribe<Hello>(signal =>
        {
            heardOnB.SetResult(signal.Text);
            return Task.CompletedTask;
        });

        await pods.A.Services.GetRequiredService<IPodSignals>().PublishAsync(new Hello("from A"));

        (await heardOnB.Task.BoundedAsync()).ShouldBe("from A");
        onA.ShouldBe(["from A"]);
    }

    // A is stopped holding the lock: its renewals end and nothing is released, so only the lease frees it for B.
    [Test]
    public async Task Lock_WhenInstanceADiesHoldingIt_ShouldFreeWithinTheLease()
    {
        await using var pods = await StartAsync(DIES);
        var name = $"test:{Guid.NewGuid():N}";
        _ = await pods.A.Services.GetRequiredService<ILiveLocks>().AcquireAsync(name);
        await ((IAsyncDisposable)pods.A.Services.GetRequiredService<ILiveLocks>()).DisposeAsync();

        await using var taken = await pods.B.Services.GetRequiredService<ILiveLocks>().AcquireAsync(name);

        taken.ShouldNotBeNull();
    }

    [Test]
    public async Task Pods_WhenBothAreUp_ShouldSeeEachOtherAlive()
    {
        await using var pods = await StartAsync();
        var a = pods.A.Services.GetRequiredService<ILivePods>();
        var b = pods.B.Services.GetRequiredService<ILivePods>();

        (await a.AliveAsync([a.Id, b.Id])).ShouldBe([a.Id, b.Id], ignoreOrder: true);
    }

    private Task<TwoInstances> StartAsync(LiveLockTiming? timing = null)
        => TwoInstances.StartAsync(_clock, configureServices: services => services.AddSingleton(timing ?? TIMING));

    private sealed record Hello(string Text);
}
