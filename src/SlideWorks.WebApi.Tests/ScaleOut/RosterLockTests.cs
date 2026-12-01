using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Join, leave and the plain reads of the roster take no deck lock (SW-1188 scale): 200 guests joining one deck at once queued on
// lock roster:<deck id>, and the ones that waited past the lock limit were refused. The lock stays for open, close, seeding a
// session and the joined count's revision read. Each interleaving here is made with a held lock or a hook, not hoped for.
[TestFixture]
[CancelAfter(60000)]
public class RosterLockTests
{
    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(5);

    private static Rig NewRig()
    {
        var clock = new FakeTimeProvider(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
        var state = new Counts();
        var store = new CountingStore(new InMemoryLiveStore(clock), state);
        var locks = new CountingLocks(new InMemoryLiveLocks(clock, LiveLockTiming.Default), state);
        var pods = new InMemoryLivePods();
        var roster = new AudienceRoster(new NoScopes(), new InMemoryAudienceEvents(NullLogger<InMemoryAudienceEvents>.Instance), store,
            locks, new InMemoryLiveSeq(clock), pods, clock, NullLogger<AudienceRoster>.Instance);
        return new Rig(roster, store, locks, state, pods.Id);
    }

    private static async Task<T> WithinAsync<T>(Task<T> task, string what, TimeSpan limit)
    {
        await Bounded.AwaitAsync(task, what, limit);
        return await task;
    }

    private sealed record Rig(AudienceRoster Roster, CountingStore Store, CountingLocks Locks, Counts State, string PodId);

    // Join, leave, seats, the count and the joined count finish while another holder has the deck's lock.
    [Test]
    public async Task Join_WhenTheDeckLockIsHeldElsewhere_ShouldStillJoinLeaveAndRead()
    {
        var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        await using var held = await rig.Locks.AcquireAsync(LiveKeys.RosterLock("deck-1"));

        await Bounded.AwaitAsync(rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1"), "a join", _bound);
        await Bounded.AwaitAsync(rig.Roster.JoinAsync("deck-1", "session-1", "guest-2", "conn-2"), "a second join", _bound);
        (await WithinAsync(rig.Roster.CountAsync("session-1"), "the count", _bound)).ShouldBe(2);
        (await WithinAsync(rig.Roster.JoinedAsync("session-1"), "the joined count", _bound)).ShouldBe(2);
        (await WithinAsync(rig.Roster.SeatsAsync("deck-1"), "the seats", _bound)).Count.ShouldBe(2);
        (await WithinAsync(rig.Roster.LeaveAsync("conn-1"), "a leave", _bound))!.Count.ShouldBe(2);
        (await WithinAsync(rig.Roster.CountAsync("session-1"), "the count after the leave", _bound)).ShouldBe(1);
    }

    // The tombstone is written, then the connection joins again (adding the same member), then the leave removes its member: the
    // leave puts the member back, because the seat is live. Without that the guest has a seat and is on no roster.
    [Test]
    public async Task Leave_WhenTheConnectionRejoinsBeforeTheMemberIsRemoved_ShouldKeepTheRejoinedMember()
    {
        var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1");
        rig.Store.HoldNextRemove(async () => await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1"));

        await Bounded.AwaitAsync(rig.Roster.LeaveAsync("conn-1"), "the leave", _bound);

        (await rig.Roster.CountAsync("session-1")).ShouldBe(1);
        (await rig.Roster.SeatsAsync("deck-1")).Select(seat => seat.ConnectionId).ShouldBe(["conn-1"]);
    }

    // A member of a dead pod is on the roster, and the deck's lock is held elsewhere: a join, the count and the seats still finish
    // (the prune takes no lock), and the dead member is gone from the roster afterwards.
    [Test]
    public async Task Join_WhenAStaleMemberExistsAndTheDeckLockIsHeldElsewhere_ShouldStillJoinAndReadAndPruneIt()
    {
        var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1");
        await rig.Store.SetAddAsync(LiveKeys.Roster("deck-1", "connections"), "dead-pod|ghost-conn|ghost-guest", TimeSpan.FromHours(1));
        await using var held = await rig.Locks.AcquireAsync(LiveKeys.RosterLock("deck-1"));

        await Bounded.AwaitAsync(rig.Roster.JoinAsync("deck-1", "session-1", "guest-2", "conn-2"), "a join beside a stale member", _bound);
        (await WithinAsync(rig.Roster.CountAsync("session-1"), "the count", _bound)).ShouldBe(2);
        (await WithinAsync(rig.Roster.SeatsAsync("deck-1"), "the seats", _bound)).Count.ShouldBe(2);

        (await rig.Store.SetMembersAsync(LiveKeys.Roster("deck-1", "connections"))).ShouldNotContain("dead-pod|ghost-conn|ghost-guest");
    }

    // A stale member (its connection left, but the member came back) is read while its connection rejoins: the rejoin has added
    // the member and written the seat before the prune removes it, so the prune finds the seat live again and puts the member back.
    [Test]
    public async Task Prune_WhenTheConnectionRejoinsBeforeTheMemberIsRemoved_ShouldKeepTheRejoinedMember()
    {
        var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1");
        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-2", "conn-2"); // keeps the session open while conn-1 leaves
        await rig.Roster.LeaveAsync("conn-1");
        await rig.Store.SetAddAsync(LiveKeys.Roster("deck-1", "connections"), $"{rig.PodId}|conn-1|guest-1", TimeSpan.FromHours(1));
        rig.Store.HoldNextRemove(async () => await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1"));

        await WithinAsync(rig.Roster.CountAsync("session-1"), "the count that prunes", _bound);

        (await WithinAsync(rig.Roster.CountAsync("session-1"), "the count after", _bound)).ShouldBe(2);
        (await rig.Roster.SeatsAsync("deck-1")).Select(seat => seat.ConnectionId).OrderBy(id => id).ShouldBe(["conn-1", "conn-2"]);
    }

    // The last two tabs of a guest close at once: each ends its own seat before it counts, so one of them sees nobody left.
    [Test]
    public async Task Leave_WhenTheLastTwoTabsCloseTogether_ShouldCountNobodyLeft()
    {
        var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-1");
        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-1", "conn-2");

        await Task.WhenAll(rig.Roster.LeaveAsync("conn-1"), rig.Roster.LeaveAsync("conn-2"));

        (await rig.Roster.CountAsync("session-1")).ShouldBe(0);
        (await rig.Roster.SeatsAsync("deck-1")).ShouldBeEmpty();
    }

    // The cost of one join into a deck that already holds guests, and the proof that none of it is under a lock. The numbers go
    // to the test output: store commands in all, under a deck lock, and lock acquisitions.
    [TestCase(0)]
    [TestCase(100)]
    [TestCase(200)]
    public async Task Join_WhenTheDeckHoldsGuests_ShouldTakeNoLock(int others)
    {
        var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        for (var n = 0; n < others; n++)
        {
            await rig.Roster.JoinAsync("deck-1", "session-1", $"other-{n}", $"other-conn-{n}");
        }
        rig.State.Reset();

        await rig.Roster.JoinAsync("deck-1", "session-1", "guest-new", "conn-new");
        var summary = $"ROSTER join with {others} guests already on the deck: {rig.State.Commands} store commands, "
            + $"{rig.State.CommandsUnderLock} under a lock, {rig.State.Acquisitions} lock acquisitions";
        await TestContext.Progress.WriteLineAsync(summary);

        rig.State.Acquisitions.ShouldBe(0, summary);
        rig.State.CommandsUnderLock.ShouldBe(0, summary);
        (await rig.Roster.JoinedAsync("session-1")).ShouldBe(others + 1);
    }

    private sealed class Counts
    {
        private int _commands;
        private int _underLock;
        private int _acquisitions;
        private int _held;

        public int Commands => Volatile.Read(ref _commands);

        public int CommandsUnderLock => Volatile.Read(ref _underLock);

        public int Acquisitions => Volatile.Read(ref _acquisitions);

        public void Reset()
        {
            Interlocked.Exchange(ref _commands, 0);
            Interlocked.Exchange(ref _underLock, 0);
            Interlocked.Exchange(ref _acquisitions, 0);
        }

        public void Command()
        {
            Interlocked.Increment(ref _commands);
            if (Volatile.Read(ref _held) > 0)
            {
                Interlocked.Increment(ref _underLock);
            }
        }

        public void Acquired()
        {
            Interlocked.Increment(ref _acquisitions);
            Interlocked.Increment(ref _held);
        }

        public void Released() => Interlocked.Decrement(ref _held);
    }

    private sealed class CountingLocks(ILiveLocks inner, Counts state) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            var lease = await inner.AcquireAsync(name, ct);
            state.Acquired();
            return new Lease(lease, state);
        }

        private sealed class Lease(IAsyncDisposable inner, Counts state) : IAsyncDisposable
        {
            public async ValueTask DisposeAsync()
            {
                state.Released();
                await inner.DisposeAsync();
            }
        }
    }

    // Counts every command. The hook of HoldNextRemove runs once, just before the next set remove.
    private sealed class CountingStore(ILiveStore inner, Counts state) : ILiveStore
    {
        private Func<Task>? _beforeRemove;

        public void HoldNextRemove(Func<Task> hook) => Volatile.Write(ref _beforeRemove, hook);

        public Task<LiveValue<T>?> GetAsync<T>(string key)
        {
            state.Command();
            return inner.GetAsync<T>(key);
        }

        public Task<long> SetAsync<T>(string key, T value, TimeSpan ttl)
        {
            state.Command();
            return inner.SetAsync(key, value, ttl);
        }

        public Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl)
        {
            state.Command();
            return inner.SetIfAbsentAsync(key, value, ttl);
        }

        public Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        {
            state.Command();
            return inner.CompareAndSetAsync(key, expectedVersion, value, ttl);
        }

        public Task<long> CompareAndSetVersionAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        {
            state.Command();
            return inner.CompareAndSetVersionAsync(key, expectedVersion, value, ttl);
        }

        public Task<bool> DeleteAsync(string key)
        {
            state.Command();
            return inner.DeleteAsync(key);
        }

        public Task<long> IncrementAsync(string key, long delta, TimeSpan ttl)
        {
            state.Command();
            return inner.IncrementAsync(key, delta, ttl);
        }

        public Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl)
        {
            state.Command();
            return inner.HashIncrementAsync(key, field, delta, ttl);
        }

        public Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key)
        {
            state.Command();
            return inner.HashGetAllAsync(key);
        }

        public Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key)
        {
            state.Command();
            return inner.HashDrainAsync(key);
        }

        public Task<bool> SetAddAsync(string key, string member, TimeSpan ttl)
        {
            state.Command();
            return inner.SetAddAsync(key, member, ttl);
        }

        public async Task<bool> SetRemoveAsync(string key, string member)
        {
            state.Command();
            if (Interlocked.Exchange(ref _beforeRemove, null) is { } hook)
            {
                await hook();
            }
            return await inner.SetRemoveAsync(key, member);
        }

        public Task<IReadOnlyList<string>> SetMembersAsync(string key)
        {
            state.Command();
            return inner.SetMembersAsync(key);
        }

        public Task<long> SetCountAsync(string key)
        {
            state.Command();
            return inner.SetCountAsync(key);
        }
    }

    private sealed class NoScopes : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => throw new InvalidOperationException("These tests write no database rows");
    }
}
