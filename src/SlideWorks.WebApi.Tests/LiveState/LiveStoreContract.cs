using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

// What every ILiveStore does, run on the in-memory and the Redis implementation (C5).
public abstract class LiveStoreContract
{
    private static readonly TimeSpan TTL = TimeSpan.FromMinutes(5);

    protected FakeTimeProvider Clock { get; } = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    protected abstract ILiveStore Store { get; }

    // Moves past the TTL: the fake clock on memory, real waiting on Redis (which is why the TTL there is the shortest allowed).
    protected abstract Task LetTtlPassAsync(ILiveStore store, string key, TimeSpan ttl);

    protected static string Key() => $"test:{Guid.NewGuid():N}";

    [Test]
    public async Task CompareAndSetVersion_WhenOtherKeysAreWrittenBetween_ShouldReturnTheVersionStored()
    {
        var key = Key();
        var first = await Store.CompareAndSetVersionAsync(key, 0, "first", TTL);
        await Store.SetAsync(Key(), "another key", TTL);

        var second = await Store.CompareAndSetVersionAsync(key, first, "second", TTL);

        first.ShouldNotBe(0);
        second.ShouldBe((await Store.GetAsync<string>(key))!.Version, "the returned version is the one the next write must expect");
        (await Store.CompareAndSetVersionAsync(key, first, "stale", TTL)).ShouldBe(0, "a refusal is 0");
    }

    [Test]
    public async Task CompareAndSet_WhenVersionIsStale_ShouldRefuse()
    {
        var key = Key();
        (await Store.CompareAndSetAsync(key, 0, "first", TTL)).ShouldBeTrue("expected 0 means absent");
        var first = (await Store.GetAsync<string>(key))!;

        (await Store.CompareAndSetAsync(key, first.Version, "second", TTL)).ShouldBeTrue();
        (await Store.CompareAndSetAsync(key, first.Version, "third", TTL)).ShouldBeFalse("the version moved on");
        (await Store.CompareAndSetAsync(key, 0, "fourth", TTL)).ShouldBeFalse("the key is not absent");

        var held = (await Store.GetAsync<string>(key))!;
        held.Value.ShouldBe("second");
        held.Version.ShouldBeGreaterThan(first.Version);
    }

    [Test]
    public async Task CompareAndSet_WhenKeyWasDeletedAndRecreated_ShouldRefuseTheOldVersion()
    {
        var key = Key();
        var old = await Store.SetAsync(key, "lease holder's read", TTL);

        (await Store.DeleteAsync(key)).ShouldBeTrue();
        await RecreateEveryWayAsync(key, old);
    }

    [Test]
    public async Task CompareAndSet_WhenKeyExpiredAndWasRecreated_ShouldRefuseTheOldVersion()
    {
        var key = Key();
        var ttl = TimeSpan.FromMilliseconds(100);
        var old = await Store.SetAsync(key, "lease holder's read", ttl);

        await LetTtlPassAsync(Store, key, ttl);
        (await Store.GetAsync<string>(key)).ShouldBeNull();
        await RecreateEveryWayAsync(key, old);
    }

    // Each way a key comes back (Set, SetIfAbsent, CompareAndSet on absent) must hand out a version that differs from the old one,
    // so the stale holder's write is refused and the newer value stands. A store that restarted versions at 1 would match here.
    private async Task RecreateEveryWayAsync(string key, long old)
    {
        var recreations = new Func<Task>[]
        {
            async () => await Store.SetAsync(key, "newer", TTL),
            async () => (await Store.SetIfAbsentAsync(key, "newer", TTL)).ShouldBeTrue(),
            async () => (await Store.CompareAndSetAsync(key, 0, "newer", TTL)).ShouldBeTrue(),
        };
        foreach (var recreate in recreations)
        {
            await Store.DeleteAsync(key);
            await recreate();

            var current = (await Store.GetAsync<string>(key))!;
            current.Version.ShouldNotBe(old, "a version is never reused for a key");
            (await Store.CompareAndSetAsync(key, old, "stale overwrite", TTL)).ShouldBeFalse("the stale holder must be refused");
            (await Store.GetAsync<string>(key))!.ShouldBe(current);
        }
    }

    [Test]
    public async Task Set_WhenWrittenAgain_ShouldRaiseTheVersion()
    {
        var key = Key();

        var first = await Store.SetAsync(key, "a", TTL);
        var second = await Store.SetAsync(key, "b", TTL);

        second.ShouldBeGreaterThan(first);
        (await Store.GetAsync<string>(key))!.ShouldBe(new LiveValue<string>("b", second));
    }

    [Test]
    public async Task SetIfAbsent_WhenTwoRace_ShouldLetOneWin()
    {
        var key = Key();

        var start = new RaceStart(20);
        var racers = Enumerable.Range(0, 20).Select(i => Task.Run(async () =>
        {
            await start.ReadyAsync(); // released only once all 20 are parked here, so the calls overlap
            return (Won: await Store.SetIfAbsentAsync(key, $"writer-{i}", TTL), Value: $"writer-{i}");
        })).ToList();
        await start.ReleaseAsync();
        var results = await Task.WhenAll(racers).BoundedAsync();

        var winners = results.Where(r => r.Won).ToList();
        winners.Count.ShouldBe(1);
        (await Store.GetAsync<string>(key))!.Value.ShouldBe(winners[0].Value);
    }

    [Test]
    public async Task CompareAndSet_WhenRacersHoldTheSameVersion_ShouldLetOneWin()
    {
        var key = Key();
        var version = await Store.SetAsync(key, "start", TTL);

        var start = new RaceStart(20);
        var racers = Enumerable.Range(0, 20).Select(i => Task.Run(async () =>
        {
            await start.ReadyAsync(); // released only once all 20 are parked here, so the calls overlap
            return (Won: await Store.CompareAndSetAsync(key, version, $"writer-{i}", TTL), Value: $"writer-{i}");
        })).ToList();
        await start.ReleaseAsync();
        var results = await Task.WhenAll(racers).BoundedAsync();

        var winners = results.Where(r => r.Won).ToList();
        winners.Count.ShouldBe(1);
        (await Store.GetAsync<string>(key))!.Value.ShouldBe(winners[0].Value);
    }

    [Test]
    public async Task Sets_WhenLastMemberIsRemoved_ShouldLeaveTheKeyAbsent()
    {
        var viaSetIfAbsent = Key();
        var viaCompareAndSet = Key();
        var viaDelete = Key();
        foreach (var key in new[] { viaSetIfAbsent, viaCompareAndSet, viaDelete })
        {
            await Store.SetAddAsync(key, "only", TTL);
            (await Store.SetRemoveAsync(key, "only")).ShouldBeTrue();
        }

        (await Store.SetIfAbsentAsync(viaSetIfAbsent, "v", TTL)).ShouldBeTrue("an emptied set is an absent key");
        (await Store.CompareAndSetAsync(viaCompareAndSet, 0, "v", TTL)).ShouldBeTrue("an emptied set is an absent key");
        (await Store.DeleteAsync(viaDelete)).ShouldBeFalse("there is nothing left to delete");
    }

    [Test]
    public async Task HashDrain_WhenIncrementsRaceTheDrain_ShouldCountEachIncrementOnce()
    {
        var key = Key();
        const int WRITERS = 4;
        const int PER_WRITER = 150;
        var writing = Task.WhenAll(Enumerable.Range(0, WRITERS).Select(_ => Task.Run(async () =>
        {
            for (var i = 0; i < PER_WRITER; i++)
            {
                await Store.HashIncrementAsync(key, "field", 1, TTL);
            }
        })));
        long drained = 0;

        while (!writing.IsCompleted)
        {
            drained += (await Store.HashDrainAsync(key)).GetValueOrDefault("field");
        }
        await writing;
        drained += (await Store.HashDrainAsync(key)).GetValueOrDefault("field");

        drained.ShouldBe(WRITERS * PER_WRITER);
        (await Store.HashGetAllAsync(key)).ShouldBeEmpty();
    }

    [Test]
    public async Task Get_WhenTtlPassed_ShouldReturnNull()
    {
        var key = Key();
        var ttl = TimeSpan.FromMilliseconds(100);
        await Store.SetAsync(key, "short lived", ttl);

        await LetTtlPassAsync(Store, key, ttl);

        (await Store.GetAsync<string>(key)).ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenValueIsMutatedAfterSet_ShouldReturnTheStoredCopy()
    {
        var key = Key();
        var written = new Box { Inner = new Note("one") };
        await Store.SetAsync(key, written, TTL);

        written.Inner.Text = "changed after set";
        var read = (await Store.GetAsync<Box>(key))!;
        read.Value.Inner.Text = "changed after get";

        (await Store.GetAsync<Box>(key))!.Value.Inner.Text.ShouldBe("one");
    }

    [Test]
    public async Task Values_WhenWritten_ShouldUseCamelCaseEnumsAndWebDefaults()
    {
        var key = Key();

        await Store.SetAsync(key, new Marked(Mark.TwoWords, "x"), TTL);

        (await Store.GetAsync<Marked>(key))!.Value.ShouldBe(new Marked(Mark.TwoWords, "x"));
        (await Store.GetAsync<Dictionary<string, string>>(key))!.Value.ShouldBe(new Dictionary<string, string> { ["mark"] = "twoWords", ["text"] = "x" });
    }

    [Test]
    public async Task Counters_WhenIncremented_ShouldAddAndDelete()
    {
        var key = Key();

        (await Store.IncrementAsync(key, 5, TTL)).ShouldBe(5);
        (await Store.IncrementAsync(key, -2, TTL)).ShouldBe(3);
        (await Store.DeleteAsync(key)).ShouldBeTrue();
        (await Store.DeleteAsync(key)).ShouldBeFalse();
        (await Store.IncrementAsync(key, 1, TTL)).ShouldBe(1);
    }

    [Test]
    public async Task Sets_WhenMembersComeAndGo_ShouldTrackThem()
    {
        var key = Key();

        (await Store.SetAddAsync(key, "a", TTL)).ShouldBeTrue();
        (await Store.SetAddAsync(key, "a", TTL)).ShouldBeFalse();
        await Store.SetAddAsync(key, "b", TTL);
        (await Store.SetCountAsync(key)).ShouldBe(2);
        (await Store.SetMembersAsync(key)).Order().ToList().ShouldBe(["a", "b"]);
        (await Store.SetRemoveAsync(key, "a")).ShouldBeTrue();
        (await Store.SetRemoveAsync(key, "a")).ShouldBeFalse();
        (await Store.SetMembersAsync(key)).ShouldBe(["b"]);
    }

    [Test]
    public async Task Hash_WhenIncrementedByField_ShouldKeepFieldsApart()
    {
        var key = Key();

        await Store.HashIncrementAsync(key, "x", 2, TTL);
        await Store.HashIncrementAsync(key, "x", 3, TTL);
        await Store.HashIncrementAsync(key, "y", 1, TTL);

        (await Store.HashGetAllAsync(key)).ShouldBe(new Dictionary<string, long> { ["x"] = 5, ["y"] = 1 }, ignoreOrder: true);
    }

    public sealed class Box
    {
        public Note Inner { get; set; } = new("");
    }

    public sealed class Note(string text)
    {
        public string Text { get; set; } = text;
    }

    public enum Mark
    {
        TwoWords,
    }

    public sealed record Marked(Mark Mark, string Text);
}
