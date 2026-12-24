using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

// The feed's bounded group change: the group add is waited on for AudienceFeedOptions.GroupChangeLimit on the injected clock,
// and the roster placement is committed only after the add and the old group's removal succeeded. The group manager is held by
// hand and the clock stepped.
[TestFixture]
public sealed class GroupPlacementTests
{
    private const string DECK = "deck-1";
    private static readonly TimeSpan _limit = TimeSpan.FromSeconds(3);

    private TimerWatchClock _clock = null!;
    private HeldGroups _groups = null!;
    private PlacementRoster _roster = null!;
    private InMemoryLiveLocks _locks = null!;
    private SignalLog _log = null!;
    private GroupPlacement _placement = null!;

    [SetUp]
    public void SetUp()
    {
        _clock = new TimerWatchClock();
        _groups = new HeldGroups();
        _roster = new PlacementRoster();
        _log = new SignalLog();
        // The lease is real time: only the group change limit is stepped.
        _locks = new InMemoryLiveLocks(TimeProvider.System, LiveLockTiming.Default);
        _placement = new GroupPlacement(_clock, new AudienceFeedOptions(), _locks, _log);
    }

    [Test]
    public void Options_ByDefault_ShouldLimitAGroupChangeToThreeSeconds()
    {
        new AudienceFeedOptions().GroupChangeLimit.ShouldBe(_limit);
    }

    [Test]
    public async Task Place_WhenTheAddAnswersInTime_ShouldCommitThePlacementAndLeaveTheOldGroup()
    {
        _roster.Seats["c1"] = "en";
        _groups.Seed("c1", "audience-slide:deck-1:en");

        (await _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th")).ShouldBeTrue();

        _roster.Seats["c1"].ShouldBe("th");
        _groups.Members.ShouldBe([("c1", "audience-slide:deck-1:th")]);
    }

    [Test]
    public async Task Place_WhenTheAddOutlastsTheLimit_ShouldLeaveThePlacementUnchanged()
    {
        _roster.Seats["c1"] = "en";
        var hold = _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await hold.Entered;

        _clock.Advance(_limit - TimeSpan.FromMilliseconds(1));
        placing.IsCompleted.ShouldBeFalse("still inside the limit");
        _clock.Advance(TimeSpan.FromMilliseconds(1));

        (await placing).ShouldBeFalse();
        _roster.Seats["c1"].ShouldBe("en");
        _roster.PlaceCalls.ShouldBe(0, "nothing was committed for a change that timed out");
    }

    [Test]
    public async Task Place_WhenTheSeatHadNoPlacementAndTheAddTimesOut_ShouldKeepItNull()
    {
        _roster.Seats["c1"] = null;
        var hold = _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await hold.Entered;
        _clock.Advance(_limit);

        (await placing).ShouldBeFalse();
        _roster.Seats["c1"].ShouldBeNull();
    }

    [Test]
    public async Task Place_WhenTheAbandonedAddSucceedsLate_ShouldNotTouchThePlacementAndTakeTheConnectionOutOfTheLateGroup()
    {
        _roster.Seats["c1"] = "en";
        var hold = _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await hold.Entered;
        _clock.Advance(_limit);
        (await placing).ShouldBeFalse();

        hold.Succeed();
        await _groups.RemovedFrom("audience-slide:deck-1:th");

        _roster.Seats["c1"].ShouldBe("en");
        _roster.PlaceCalls.ShouldBe(0);
        _groups.Members.ShouldNotContain(("c1", "audience-slide:deck-1:th"), "the late add is undone");
    }

    [Test]
    public async Task Place_WhenTheAbandonedAddFailsLate_ShouldNotTouchThePlacement()
    {
        _roster.Seats["c1"] = "en";
        var hold = _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await hold.Entered;
        _clock.Advance(_limit);
        (await placing).ShouldBeFalse();

        hold.Fail();
        // A later attempt for the same connection goes through: the failed late one left nothing behind.
        (await _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th")).ShouldBeTrue();

        _roster.Seats["c1"].ShouldBe("th");
        _roster.PlaceCalls.ShouldBe(1, "only the second attempt committed");
    }

    [Test]
    public async Task Place_WhenALateAddSucceedsAfterANewerAttemptForAnotherGroup_ShouldUndoTheLateAdd()
    {
        _roster.Seats["c1"] = "en";
        var hold = _groups.HoldNextAdd();
        var first = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await hold.Entered;
        _clock.Advance(_limit);
        (await first).ShouldBeFalse();
        (await _placement.PlaceAsync(_roster, _groups, DECK, "c1", "ja")).ShouldBeTrue();

        hold.Succeed();
        await _groups.RemovedFrom("audience-slide:deck-1:th");

        _roster.Seats["c1"].ShouldBe("ja");
        _groups.Members.ShouldBe([("c1", "audience-slide:deck-1:ja")]);
    }

    [Test]
    public async Task Place_WhenTheLateAddSucceedsAfterAnotherPodPlacedThatGroup_ShouldKeepTheConnectionInIt()
    {
        _roster.Seats["c1"] = "en";
        var hold = _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await hold.Entered;
        _clock.Advance(_limit);
        (await placing).ShouldBeFalse();

        // Another pod placed the connection in th while this pod's add was out.
        _roster.Seats["c1"] = "th";
        hold.Succeed();
        await _roster.SeatRead;
        // The cleanup runs under the feed lease: once the lease is free again it is done.
        await (await _locks.AcquireAsync(LiveKeys.FeedLock(DECK))).DisposeAsync();

        _groups.Members.ShouldContain(("c1", "audience-slide:deck-1:th"), "the shared placement names the group, so the late cleanup leaves it");
    }

    [Test]
    public async Task PlaceLeased_WhenTheFeedLeaseIsHeld_ShouldNotChangeAGroupUntilItIsFree()
    {
        _roster.Seats["c1"] = "en";
        var lease = await _locks.AcquireAsync(LiveKeys.FeedLock(DECK));
        var placing = _placement.PlaceLeasedAsync(_roster, _groups, DECK, "c1", "th");

        // Every fake here completes at once, so a placement that did not wait for the lease would be done by now.
        placing.IsCompleted.ShouldBeFalse();
        _groups.Members.ShouldBeEmpty();
        _roster.SeatReadCount.ShouldBe(0);

        await lease.DisposeAsync();

        (await placing).ShouldBeTrue();
        _roster.Seats["c1"].ShouldBe("th");
    }

    [Test]
    public async Task Place_WhenTheFirstAddLandsWhileASecondIsHeld_ShouldKeepTheSecondAndNotThrowWhenItTimesOut()
    {
        _roster.Seats["c1"] = "en";
        var firstHold = _groups.HoldNextAdd();
        var first = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await firstHold.Entered;
        _clock.Advance(_limit);
        (await first).ShouldBeFalse();
        var secondHold = _groups.HoldNextAdd();
        var second = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await secondHold.Entered;

        // The first add lands while the second, for the same group, is still out: the second stays recorded.
        firstHold.Succeed();
        await _log.SkippedUndo;
        _clock.Advance(_limit);

        (await second).ShouldBeFalse("a timeout of the second add must not throw for want of its record");
        _roster.Seats["c1"].ShouldBe("en");

        secondHold.Succeed();
        await _groups.RemovedFrom("audience-slide:deck-1:th");
        _groups.Members.ShouldBeEmpty("the second add's late cleanup finds the shared placement still en");
    }

    [Test]
    public async Task Place_WhenTheOldGroupRemovalFailsAtOnce_ShouldPropagateAndNotCommitThePlacement()
    {
        _roster.Seats["c1"] = "en";
        _groups.Seed("c1", "audience-slide:deck-1:en");
        _groups.FailNextRemoveAtOnce();

        await Should.ThrowAsync<InvalidOperationException>(() => _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th"));

        _roster.Seats["c1"].ShouldBe("en", "a seat is not committed to th while the old group still has it");
        _roster.PlaceCalls.ShouldBe(0);
        // The next attempt adds and removes again, and then commits.
        (await _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th")).ShouldBeTrue();
        _roster.Seats["c1"].ShouldBe("th");
        _groups.Members.ShouldBe([("c1", "audience-slide:deck-1:th")]);
    }

    [Test]
    public async Task Place_WhenTheOldGroupRemovalOutlastsTheLimit_ShouldNotCommitAndRetryOnTheNextPlacement()
    {
        _roster.Seats["c1"] = "en";
        _groups.Seed("c1", "audience-slide:deck-1:en");
        var removal = _groups.HoldNextRemove();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th");
        await removal.Entered;
        // The removal is reached on another thread, before its limit is set. A clock stepped first would never end the wait.
        await _clock.TimersSet(2, "the limits of the add and of the removal to be set");
        _clock.Advance(_limit);

        (await placing).ShouldBeFalse();
        _roster.Seats["c1"].ShouldBe("en");
        _roster.PlaceCalls.ShouldBe(0);

        removal.Fail();
        (await _placement.PlaceAsync(_roster, _groups, DECK, "c1", "th")).ShouldBeTrue();
        _roster.Seats["c1"].ShouldBe("th");
        _groups.Members.ShouldBe([("c1", "audience-slide:deck-1:th")]);
    }

    // A fake clock that tells how many timers were set on it, so a test can wait for a limit to be set before it steps over it.
    private sealed class TimerWatchClock : FakeTimeProvider
    {
        private int _timers;

        public Task TimersSet(int count, string what) => Bounded.UntilAsync(() => Task.FromResult(Volatile.Read(ref _timers) >= count), what);

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var timer = base.CreateTimer(callback, state, dueTime, period);
            Interlocked.Increment(ref _timers);
            return timer;
        }
    }

    private sealed class Hold
    {
        private readonly TaskCompletionSource _gate = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _entered = new(TaskCreationOptions.RunContinuationsAsynchronously);

        // Wait that fails instead of hanging.
        public Task Entered => Bounded.AwaitAsync(_entered.Task, "the held change to be reached");

        public void Enter() => _entered.TrySetResult();

        public Task Released => _gate.Task;

        public void Succeed() => _gate.SetResult();

        public void Fail() => _gate.SetException(new InvalidOperationException("no ack"));
    }

    private sealed class SignalLog : ILogger<GroupPlacement>
    {
        private readonly TaskCompletionSource _skipped = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task SkippedUndo => Bounded.AwaitAsync(_skipped.Task, "the late add to be settled");

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (formatter(state, exception).Contains("newer attempt", StringComparison.Ordinal))
            {
                _skipped.TrySetResult();
            }
        }
    }

    private sealed class HeldGroups : IGroupManager
    {
        private readonly Lock _lock = new();
        private readonly Queue<Hold> _addHolds = [];
        private readonly Queue<Hold> _removeHolds = [];
        private readonly Dictionary<string, TaskCompletionSource> _removals = [];
        private readonly HashSet<(string Connection, string Group)> _members = [];
        private bool _failNextRemove;

        public IReadOnlyCollection<(string Connection, string Group)> Members
        {
            get
            {
                lock (_lock)
                {
                    return [.. _members];
                }
            }
        }

        // Completes when the group has been removed from (for anyone), whether before or after the call.
        public Task RemovedFrom(string groupName)
        {
            lock (_lock)
            {
                return Bounded.AwaitAsync(RemovalOf(groupName).Task, $"the removal from {groupName}");
            }
        }

        private TaskCompletionSource RemovalOf(string groupName)
        {
            if (!_removals.TryGetValue(groupName, out var removal))
            {
                _removals[groupName] = removal = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            }
            return removal;
        }

        public void Seed(string connectionId, string groupName)
        {
            lock (_lock)
            {
                _members.Add((connectionId, groupName));
            }
        }

        public Hold HoldNextAdd()
        {
            var hold = new Hold();
            lock (_lock)
            {
                _addHolds.Enqueue(hold);
            }
            return hold;
        }

        public Hold HoldNextRemove()
        {
            var hold = new Hold();
            lock (_lock)
            {
                _removeHolds.Enqueue(hold);
            }
            return hold;
        }

        // The next removal returns a task that is already faulted.
        public void FailNextRemoveAtOnce()
        {
            lock (_lock)
            {
                _failNextRemove = true;
            }
        }

        public async Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            Hold? hold;
            lock (_lock)
            {
                _addHolds.TryDequeue(out hold);
            }
            if (hold is not null)
            {
                hold.Enter();
                await hold.Released;
            }
            lock (_lock)
            {
                _members.Add((connectionId, groupName));
            }
        }

        public async Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            Hold? hold;
            lock (_lock)
            {
                if (_failNextRemove)
                {
                    _failNextRemove = false;
                    throw new InvalidOperationException("no ack");
                }
                _removeHolds.TryDequeue(out hold);
            }
            if (hold is not null)
            {
                hold.Enter();
                await hold.Released;
            }
            lock (_lock)
            {
                _members.Remove((connectionId, groupName));
                RemovalOf(groupName).TrySetResult();
            }
        }
    }

    private sealed class PlacementRoster : IAudienceRoster
    {
        private readonly TaskCompletionSource _seatRead = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public IDictionary<string, string?> Seats { get; } = new Dictionary<string, string?>();

        public int PlaceCalls { get; private set; }

        public int SeatReadCount { get; private set; }

        // Completes at the first read of a seat.
        public Task SeatRead => Bounded.AwaitAsync(_seatRead.Task, "the seat to be read");

        public Task<AudienceSeat?> ReadSeatAsync(string connectionId)
        {
            SeatReadCount++;
            _seatRead.TrySetResult();
            return Task.FromResult<AudienceSeat?>(Seats.TryGetValue(connectionId, out var placed) ? new AudienceSeat(connectionId, null, placed) : null);
        }

        public Task<AudienceSeat?> PlaceAsync(string connectionId, string language, string deckId)
        {
            PlaceCalls++;
            if (!Seats.TryGetValue(connectionId, out var placed))
            {
                return Task.FromResult<AudienceSeat?>(null);
            }
            Seats[connectionId] = language;
            return Task.FromResult<AudienceSeat?>(new AudienceSeat(connectionId, null, placed));
        }

        public Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId) => throw new NotSupportedException();

        public Task<RosterLeave?> LeaveAsync(string connectionId) => throw new NotSupportedException();

        public Task<string?> DeckOfAsync(string connectionId) => throw new NotSupportedException();

        public Task ChooseAsync(string connectionId, string language) => throw new NotSupportedException();

        public Task ListenAsync(string connectionId, bool listening) => throw new NotSupportedException();

        public Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId) => throw new NotSupportedException();

        public Task<int> CountAsync(string sessionId) => throw new NotSupportedException();

        public Task<int> JoinedAsync(string sessionId) => throw new NotSupportedException();

        public Task<JoinedReading?> ReadJoinedAsync(string sessionId) => throw new NotSupportedException();

        public Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId) => throw new NotSupportedException();

        public Task OpenedAsync(string deckId, string sessionId) => throw new NotSupportedException();

        public Task ClosedAsync(string deckId, string sessionId) => throw new NotSupportedException();
    }
}
