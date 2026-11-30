using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

// The feed's bounded group change: the group add is waited on for AudienceFeedOptions.GroupChangeLimit on the injected clock,
// and the roster placement is committed only after it succeeded. The group manager is held by hand and the clock stepped.
[TestFixture]
public sealed class GroupPlacementTests
{
    private const string DECK = "deck-1";
    private static readonly TimeSpan _limit = TimeSpan.FromSeconds(3);

    private FakeTimeProvider _clock = null!;
    private HeldGroups _groups = null!;
    private PlacementRoster _roster = null!;
    private GroupPlacement _placement = null!;

    [SetUp]
    public void SetUp()
    {
        _clock = new FakeTimeProvider();
        _groups = new HeldGroups();
        _roster = new PlacementRoster();
        _placement = new GroupPlacement(_clock, new AudienceFeedOptions(), NullLogger<GroupPlacement>.Instance);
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

        (await _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "th", "en"), "th")).ShouldBeTrue();

        _roster.Seats["c1"].ShouldBe("th");
        _groups.Members.ShouldBe([("c1", "audience-slide:deck-1:th")]);
    }

    [Test]
    public async Task Place_WhenTheAddOutlastsTheLimit_ShouldLeaveThePlacementUnchanged()
    {
        _roster.Seats["c1"] = "en";
        _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "th", "en"), "th");
        await _groups.AddEntered;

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
        _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", null, null), "th");
        await _groups.AddEntered;
        _clock.Advance(_limit);

        (await placing).ShouldBeFalse();
        _roster.Seats["c1"].ShouldBeNull();
    }

    [Test]
    public async Task Place_WhenTheAbandonedAddSucceedsLate_ShouldNotTouchThePlacementAndTakeTheConnectionOutOfTheLateGroup()
    {
        _roster.Seats["c1"] = "en";
        _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "th", "en"), "th");
        await _groups.AddEntered;
        _clock.Advance(_limit);
        (await placing).ShouldBeFalse();

        _groups.SucceedHeldAdd();
        await _groups.RemovedFrom("audience-slide:deck-1:th");

        _roster.Seats["c1"].ShouldBe("en");
        _roster.PlaceCalls.ShouldBe(0);
        _groups.Members.ShouldNotContain(("c1", "audience-slide:deck-1:th"), "the late add is undone");
    }

    [Test]
    public async Task Place_WhenTheAbandonedAddFailsLate_ShouldNotTouchThePlacement()
    {
        _roster.Seats["c1"] = "en";
        _groups.HoldNextAdd();
        var placing = _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "th", "en"), "th");
        await _groups.AddEntered;
        _clock.Advance(_limit);
        (await placing).ShouldBeFalse();

        _groups.FailHeldAdd();
        // A later attempt for the same connection goes through: the failed late one left nothing behind.
        (await _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "th", "en"), "th")).ShouldBeTrue();

        _roster.Seats["c1"].ShouldBe("th");
        _roster.PlaceCalls.ShouldBe(1, "only the second attempt committed");
    }

    [Test]
    public async Task Place_WhenALateAddSucceedsAfterANewerAttemptForAnotherGroup_ShouldUndoTheLateAdd()
    {
        _roster.Seats["c1"] = "en";
        _groups.HoldNextAdd();
        var first = _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "th", "en"), "th");
        await _groups.AddEntered;
        _clock.Advance(_limit);
        (await first).ShouldBeFalse();
        (await _placement.PlaceAsync(_roster, _groups, DECK, new AudienceSeat("c1", "ja", "en"), "ja")).ShouldBeTrue();

        _groups.SucceedHeldAdd();
        await _groups.RemovedFrom("audience-slide:deck-1:th");

        _roster.Seats["c1"].ShouldBe("ja");
        _groups.Members.ShouldBe([("c1", "audience-slide:deck-1:ja")]);
    }

    private sealed class HeldGroups : IGroupManager
    {
        private readonly Lock _lock = new();
        private TaskCompletionSource? _held;
        private TaskCompletionSource? _gate;
        private readonly TaskCompletionSource _entered = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly Dictionary<string, TaskCompletionSource> _removals = [];

        private readonly List<(string Connection, string Group)> _members = [];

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

        // Wait that fails instead of hanging.
        public Task AddEntered => WithinLimitAsync(_entered.Task);

        // Completes when the group has been removed from (for anyone), whether before or after the call.
        public Task RemovedFrom(string groupName)
        {
            lock (_lock)
            {
                return WithinLimitAsync(RemovalOf(groupName).Task);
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

        private static async Task WithinLimitAsync(Task task)
        {
            if (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit)) != task)
            {
                throw new TimeoutException("Not reached within the limit.");
            }
            await task;
        }

        public void HoldNextAdd() => _held = _gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        public void SucceedHeldAdd() => _gate!.SetResult();

        public void FailHeldAdd() => _gate!.SetException(new InvalidOperationException("no ack"));

        public async Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            var held = Interlocked.Exchange(ref _held, null);
            if (held is not null)
            {
                _entered.TrySetResult();
                await held.Task;
            }
            lock (_lock)
            {
                _members.Add((connectionId, groupName));
            }
        }

        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            lock (_lock)
            {
                _members.Remove((connectionId, groupName));
                RemovalOf(groupName).TrySetResult();
            }
            return Task.CompletedTask;
        }
    }

    private sealed class PlacementRoster : IAudienceRoster
    {
        public IDictionary<string, string?> Seats { get; } = new Dictionary<string, string?>();

        public int PlaceCalls { get; private set; }

        public Task<AudienceSeat?> PlaceAsync(string connectionId, string language, string deckId)
        {
            PlaceCalls++;
            var before = new AudienceSeat(connectionId, null, Seats[connectionId]);
            Seats[connectionId] = language;
            return Task.FromResult<AudienceSeat?>(before);
        }

        public Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId) => throw new NotSupportedException();

        public Task<RosterLeave?> LeaveAsync(string connectionId) => throw new NotSupportedException();

        public Task<string?> DeckOfAsync(string connectionId) => throw new NotSupportedException();

        public Task ChooseAsync(string connectionId, string language) => throw new NotSupportedException();

        public Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId) => throw new NotSupportedException();

        public Task<int> CountAsync(string sessionId) => throw new NotSupportedException();

        public Task<int> JoinedAsync(string sessionId) => throw new NotSupportedException();

        public Task<JoinedReading?> ReadJoinedAsync(string sessionId) => throw new NotSupportedException();

        public Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId) => throw new NotSupportedException();

        public Task OpenedAsync(string deckId, string sessionId) => throw new NotSupportedException();

        public Task ClosedAsync(string deckId, string sessionId) => throw new NotSupportedException();
    }
}
