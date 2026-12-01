using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

// What every ILiveSeq does (C5): strictly rising per scope, never behind the wall clock.
public abstract class LiveSeqContract
{
    protected FakeTimeProvider Clock { get; } = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    protected abstract ILiveSeq Seq { get; }

    protected static string Scope() => $"test-{Guid.NewGuid():N}";

    [Test]
    public async Task Next_WhenCalledConcurrently_ShouldBeStrictlyIncreasing()
    {
        var scope = Scope();
        const int CALLERS = 8;
        const int PER_CALLER = 100;

        var perCaller = await Task.WhenAll(Enumerable.Range(0, CALLERS).Select(_ => Task.Run(async () =>
        {
            var seen = new List<long>();
            for (var i = 0; i < PER_CALLER; i++)
            {
                seen.Add(await Seq.NextAsync(scope));
            }
            return seen;
        })));

        foreach (var seen in perCaller)
        {
            seen.Zip(seen.Skip(1)).ShouldAllBe(pair => pair.Second > pair.First);
        }
        perCaller.SelectMany(seen => seen).Distinct().Count().ShouldBe(CALLERS * PER_CALLER);
    }

    [Test]
    public async Task Next_WhenStoredValueIsBehindTheClock_ShouldReturnAtLeastNowMs()
    {
        var scope = Scope();
        var first = await Seq.NextAsync(scope);

        Clock.Advance(TimeSpan.FromMinutes(5));
        var next = await Seq.NextAsync(scope);

        first.ShouldBeGreaterThanOrEqualTo(Clock.GetUtcNow().AddMinutes(-5).ToUnixTimeMilliseconds());
        next.ShouldBeGreaterThanOrEqualTo(Clock.GetUtcNow().ToUnixTimeMilliseconds());
        next.ShouldBeGreaterThan(first + 1);
    }

    // A burst faster than one a millisecond, under a clock that does not move: the floor is far behind, the sequence still rises.
    [Test]
    public async Task Next_WhenStoredValueIsAheadOfTheClock_ShouldKeepRising()
    {
        var scope = Scope();
        var previous = await Seq.NextAsync(scope);

        for (var i = 0; i < 200; i++)
        {
            var next = await Seq.NextAsync(scope);
            next.ShouldBe(previous + 1);
            previous = next;
        }
    }

    [Test]
    public async Task Next_WhenScopesDiffer_ShouldKeepThemApart()
    {
        var first = Scope();
        var second = Scope();
        await Seq.NextAsync(first);
        await Seq.NextAsync(first);
        await Seq.NextAsync(first);

        var inSecond = await Seq.NextAsync(second);

        inSecond.ShouldBeLessThan(await Seq.NextAsync(first));
    }
}
