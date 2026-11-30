using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The roster's read-modify-write under its lock, with one caller held in the window a second pod uses (C5, C9). The roster runs
// over the in-memory primitives with a Gate in front of the store, so each interleaving is made, not hoped for. Session ids are
// not Guids, so no database write is involved.
[TestFixture]
[CancelAfter(60000)]
public class RosterRaceTests
{
    // Tests of this fixture may run side by side, so each one builds its own rig.
    private static Rig NewRig()
    {
        var clock = new FakeTimeProvider(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
        var gate = new Gate();
        var store = new InMemoryLiveStore(clock);
        var roster = new AudienceRoster(new NoScopes(), new InMemoryAudienceEvents(NullLogger<InMemoryAudienceEvents>.Instance), new GatedLiveStore(store, gate),
            new InMemoryLiveLocks(clock, LiveLockTiming.Default), new InMemoryLiveSeq(clock), new InMemoryLivePods(), clock, NullLogger<AudienceRoster>.Instance);
        return new Rig(gate, store, roster);
    }

    private sealed record Rig(Gate Gate, InMemoryLiveStore Store, AudienceRoster Roster) : IDisposable
    {
        public void Dispose() => Gate.Release();
    }

    // The opener's lease lapsed while it was held and a newer owner wrote the session: its write is refused, not laid over.
    [Test]
    public async Task Opened_WhenTheSessionChangedUnderTheLease_ShouldFailAndKeepTheNewerWrite()
    {
        using var rig = NewRig();
        rig.Gate.Arm("cas-before:roster-session:deck-1");
        var opening = Task.Run(() => rig.Roster.OpenedAsync("deck-1", "session-old"));
        await rig.Gate.EnteredAsync();
        await rig.Store.SetAsync("roster-session:deck-1", "7:session-new", LiveKeys.AreaTtl);
        rig.Gate.Release();

        await Should.ThrowAsync<LiveUnavailableException>(async () => await opening);
        (await rig.Store.GetAsync<string>("roster-session:deck-1"))!.Value.ShouldBe("7:session-new");
    }

    [Test]
    public async Task Closed_WhenTheClosedMarkerChangedUnderTheLease_ShouldFailAndKeepTheNewerWrite()
    {
        using var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-1", "session-1");
        rig.Gate.Arm("cas-before:roster:deck-1:closed");
        var closing = Task.Run(() => rig.Roster.ClosedAsync("deck-1", "session-1"));
        await rig.Gate.EnteredAsync();
        await rig.Store.SetAsync("roster:deck-1:closed", "session-newer", LiveKeys.AreaTtl);
        rig.Gate.Release();

        await Should.ThrowAsync<LiveUnavailableException>(closing);
        (await rig.Store.GetAsync<string>("roster:deck-1:closed"))!.Value.ShouldBe("session-newer");
        (await rig.Roster.CountAsync("session-1")).ShouldBe(0);
    }

    // A leave read the connection on deck 1, then the connection rejoined on deck 2 before the leave had its lock: the leave
    // takes the record that is there now, so deck 2 keeps no ghost of a connection that has gone.
    [Test]
    public async Task Leave_WhenTheConnectionRejoinsAnotherDeckFirst_ShouldLeaveNoGhostConnection()
    {
        using var rig = NewRig();
        await rig.Roster.OpenedAsync("deck-2", "session-2");
        await rig.Roster.JoinAsync("deck-1", null, "guest-1", "conn-1");
        rig.Gate.Arm("get-after:roster-conn:conn-1");
        var leaving = Task.Run(() => rig.Roster.LeaveAsync("conn-1"));
        await rig.Gate.EnteredAsync();
        await rig.Roster.JoinAsync("deck-2", "session-2", "guest-1", "conn-1");
        (await rig.Roster.CountAsync("session-2")).ShouldBe(1);
        rig.Gate.Release();
        await leaving;

        (await rig.Roster.CountAsync("session-2")).ShouldBe(0);
        (await rig.Roster.DeckOfAsync("conn-1")).ShouldBeNull();
        (await rig.Roster.SeatsAsync("deck-1")).ShouldBeEmpty();
        (await rig.Roster.SeatsAsync("deck-2")).ShouldBeEmpty();
    }

    // The roster reaches the database only for a session id that is a Guid; these tests use plain ids.
    private sealed class NoScopes : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => throw new InvalidOperationException("These tests write no database rows");
    }
}
