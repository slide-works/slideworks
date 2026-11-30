using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.RateLimits;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Join;

// Where the in-flight slot is held: from the lookup's place at the database until the code is classified as a hit or a miss, so
// guests queueing for a connection hold none while lookups that are reading the code's session stay under MAX_IN_FLIGHT. The
// reads are held open here, with the real limiter on a fake clock.
[TestFixture]
[CancelAfter(30000)]
public class JoinCodeLookupTests
{
    private const string CALLER = "203.0.113.7";
    private const string CODE = "ABC123";
    private const string DECK = "Deck1";

    [Test]
    public async Task FindAsync_WhenGuestsAreReadingTheSession_ShouldHoldASlotEachUntilTheyAreClassified()
    {
        var limiter = new JoinLookupLimiter(new FakeTimeProvider());
        var sessions = new SlowPhaseSessions();
        var guests = JoinLookupLimiter.MAX_IN_FLIGHT;

        var joins = Enumerable.Range(0, guests).Select(_ => sessions.FindAsync(limiter, CALLER, CODE, () => new InvalidOperationException("refused"))).ToList();
        await Bounded.AwaitAsync(sessions.AllReadingAsync(guests), "Every guest reading the session", TimeSpan.FromSeconds(10));

        limiter.Allow(CALLER).ShouldBeFalse("a lookup that is not yet classified still holds its slot");
        sessions.ReleasePhase();
        (await Task.WhenAll(joins)).ShouldAllBe(found => found != null);
        limiter.Allow(CALLER).ShouldBeTrue("every lookup was classified as a hit, so no slot is held");
    }

    [Test]
    public async Task FindAsync_WhenMoreGuestsThanTheCapLookUpAPrivateDeckAtOnce_ShouldReadAtMostTheCapAndRefuseTheRest()
    {
        var limiter = new JoinLookupLimiter(new FakeTimeProvider());
        var sessions = new SlowPhaseSessions { NoSession = true };
        var guests = JoinLookupLimiter.MAX_IN_FLIGHT * 2;

        var joins = Enumerable.Range(0, guests).Select(_ => sessions.FindAsync(limiter, CALLER, CODE, () => new InvalidOperationException("refused"))).ToList();
        await Bounded.AwaitAsync(sessions.AllReadingAsync(JoinLookupLimiter.MAX_IN_FLIGHT), "The cap's worth of guests reading the session", TimeSpan.FromSeconds(10));
        var refused = joins.Select(j => j.IsFaulted).ToList();

        refused.Count(r => r).ShouldBe(guests - JoinLookupLimiter.MAX_IN_FLIGHT, "lookups beyond the cap are refused until the earlier ones are classified");
        sessions.Reading.ShouldBe(JoinLookupLimiter.MAX_IN_FLIGHT, "private-deck misses stay bounded by the in-flight cap");
        sessions.ReleasePhase();
        var results = await Task.WhenAll(joins.Where(j => !j.IsFaulted));
        results.ShouldAllBe(found => found == null);
    }

    [Test]
    public async Task FindAsync_WhenMoreGuestsThanTheCapAreQueuedForTheDatabase_ShouldRefuseNoneAndHoldNoSlot()
    {
        var limiter = new JoinLookupLimiter(new FakeTimeProvider());
        var sessions = new SlowPhaseSessions { HoldReservations = true };
        sessions.ReleasePhase();
        var guests = JoinLookupLimiter.MAX_IN_FLIGHT * 2;

        var joins = Enumerable.Range(0, guests).Select(_ => sessions.FindAsync(limiter, CALLER, CODE, () => new InvalidOperationException("refused"))).ToList();
        await Bounded.AwaitAsync(sessions.AllReservedAsync(guests), "Every guest queued at the database", TimeSpan.FromSeconds(10));

        sessions.Reservations.ShouldBe(guests);
        limiter.Allow(CALLER).ShouldBeTrue("waiting for a connection is not a lookup in flight");
        limiter.Hit(CALLER);
        sessions.ReleaseReservations();
        (await Task.WhenAll(joins)).ShouldAllBe(found => found != null);
    }

    [Test]
    public async Task FindAsync_WhenTheCallerIsOutOfMisses_ShouldRefuseBeforeReservingTheDatabase()
    {
        var limiter = new JoinLookupLimiter(new FakeTimeProvider());
        var sessions = new SlowPhaseSessions { NoSession = true };
        sessions.ReleasePhase();
        for (var i = 0; i < JoinLookupLimiter.MAX_MISSES; i++)
        {
            await sessions.FindAsync(limiter, CALLER, CODE, () => new InvalidOperationException("refused"));
        }
        var reservations = sessions.Reservations;

        var refused = await Should.ThrowAsync<InvalidOperationException>(() => sessions.FindAsync(limiter, CALLER, CODE, () => new InvalidOperationException("refused")));

        refused.Message.ShouldBe("refused");
        sessions.Reservations.ShouldBe(reservations);
    }

    [Test]
    public async Task FindAsync_WhenTheCodeFindsADeckWithNoSession_ShouldCountAMiss()
    {
        var limiter = new JoinLookupLimiter(new FakeTimeProvider());
        var sessions = new SlowPhaseSessions { NoSession = true };
        sessions.ReleasePhase();

        for (var i = 0; i < JoinLookupLimiter.MAX_MISSES; i++)
        {
            (await sessions.FindAsync(limiter, CALLER, CODE, () => new InvalidOperationException("refused"))).ShouldBeNull();
        }

        limiter.Allow(CALLER).ShouldBeFalse("a private deck's code is a miss like any other");
    }

    private sealed class SlowPhaseSessions : IAudienceSessions
    {
        private readonly TaskCompletionSource _phase = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _reading;
        private int _expected;

        private readonly TaskCompletionSource _reserve = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _reservations;

        public bool NoSession { get; init; }

        public bool HoldReservations { get; init; }

        public int Reservations => Volatile.Read(ref _reservations);

        public int Reading => Volatile.Read(ref _reading);

        private readonly TaskCompletionSource _allReserved = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _reservedExpected;

        public Task AllReservedAsync(int expected)
        {
            Volatile.Write(ref _reservedExpected, expected);
            if (Reservations >= expected)
            {
                _allReserved.TrySetResult();
            }
            return _allReserved.Task;
        }

        public void ReleaseReservations() => _reserve.TrySetResult();

        public async ValueTask<IAsyncDisposable> ReserveLookupAsync()
        {
            var reserved = Interlocked.Increment(ref _reservations);
            if (reserved >= Volatile.Read(ref _reservedExpected) && Volatile.Read(ref _reservedExpected) > 0)
            {
                _allReserved.TrySetResult();
            }
            if (HoldReservations)
            {
                await _reserve.Task;
            }
            return new Reservation();
        }

        public Task AllReadingAsync(int expected)
        {
            Volatile.Write(ref _expected, expected);
            if (Volatile.Read(ref _reading) >= expected)
            {
                _all.TrySetResult();
            }
            return _all.Task;
        }

        public void ReleasePhase() => _phase.TrySetResult();

        public Task<AudienceSessionRef?> FindAsync(string code) => throw new NotSupportedException("The limited lookup reads the code and the phase apart.");

        public Task<string?> DeckIdOfCodeAsync(string code) => Task.FromResult<string?>(DECK);

        public async Task<AudienceSessionRef?> ForDeckAsync(string deckId)
        {
            var reading = Interlocked.Increment(ref _reading);
            if (reading >= Volatile.Read(ref _expected) && Volatile.Read(ref _expected) > 0)
            {
                _all.TrySetResult();
            }
            await _phase.Task;
            return NoSession ? null : new AudienceSessionRef(deckId, null, AudiencePhase.Lobby);
        }
    }

    private sealed class Reservation : IAsyncDisposable
    {
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
