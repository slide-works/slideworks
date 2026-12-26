using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Clock;

// Rounds that close themselves (SW-11 C1): the service that waits for deadlines, alone over made-up sources, and in the
// app over real poll rounds. A host's clock moves only when a test moves it, in steps of 2 seconds or more, so the
// service's longest sleep always ends; TurnProbe says when the turn that saw the new time has run.
[TestFixture]
[CancelAfter(120000)]
public class RoundDeadlinesTests : PollTestFixture
{
    private const int LIMIT = 10;

    private const string TIMED_OUT = "closed poll on slide 2 when time ran out with 0 answers";

    private readonly TurnProbe _probe = new();

    private readonly CloseHooks _hooks = new();

    // The decks whose next refresh, or next publish, fails.
    private readonly ConcurrentDictionary<string, bool> _refreshFails = new();

    private readonly ConcurrentDictionary<string, bool> _publishFails = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        services.AddSingleton<IRoundDeadlineSource>(_probe);
        FakePollPublisher.AddTo(services);
        FakeAudienceRelay.AddTo(services);
        services.AddSingleton<IAudienceRelay>(provider => new FailingRelay(provider.GetRequiredService<FakeAudienceRelay>(), _refreshFails));
        services.AddSingleton<IPollPublisher>(provider => new FailingPublisher(provider.GetRequiredService<FakePollPublisher>(), _publishFails));
        HookCloses(services, _hooks);
    }

    [TearDown]
    public void ReleaseHooks() => _hooks.Reset();

    [Test]
    public async Task Run_WhenTimeIsUp_ShouldCloseTheRoundOnce()
    {
        var poll = await OpenWithLimitAsync();
        var refreshes = Factory.Services.GetRequiredService<FakeAudienceRelay>();
        var publisher = Factory.Services.GetRequiredService<FakePollPublisher>();
        var publishedAtOpen = publisher.PublishedFor(poll.DeckId).Count;
        var refreshedAtOpen = refreshes.RefreshedFor(poll.DeckId);

        await AdvanceAsync(TimeSpan.FromSeconds(LIMIT) + TimeSpan.FromMilliseconds(400));
        var beforeGraceEnds = await RoundAsync(poll);
        await AdvanceAsync(TimeSpan.FromSeconds(2));
        var closed = await RoundAsync(poll);
        await AdvanceAsync(TimeSpan.FromMinutes(1));
        var entries = await ClosedEntriesAsync(poll.DeckId);

        beforeGraceEnds.ClosedAt.ShouldBeNull();
        closed.ClosedAt.ShouldNotBeNull();
        closed.Final.ShouldNotBeNull().Answered.ShouldBe(0);
        var entry = entries.ShouldHaveSingleItem();
        entry.Summary.ShouldBe(TIMED_OUT);
        entry.ActorName.ShouldBe("SlideWorks");
        entry.ActorUserId.ShouldBeNull();
        publisher.PublishedFor(poll.DeckId).Count.ShouldBe(publishedAtOpen + 1);
        refreshes.RefreshedFor(poll.DeckId).ShouldBe(refreshedAtOpen + 1);
    }

    [TestCase("refresh", 0, 1, 1, 2)]
    [TestCase("publish", 1, 0, 2, 1)]
    public async Task Run_WhenTheAnnouncementFailsOnce_ShouldAnnounceTheCloseAtTheNextTurn(string failing, int refreshedFirst, int publishedFirst, int refreshed, int published)
    {
        var poll = await OpenWithLimitAsync();
        var relay = Factory.Services.GetRequiredService<FakeAudienceRelay>();
        var publisher = Factory.Services.GetRequiredService<FakePollPublisher>();
        var publishedAtOpen = publisher.PublishedFor(poll.DeckId).Count;
        var refreshedAtOpen = relay.RefreshedFor(poll.DeckId);
        (failing == "refresh" ? _refreshFails : _publishFails)[poll.DeckId] = true;

        await AdvanceAsync(TimeSpan.FromSeconds(LIMIT + 2));
        var afterTheClose = (Refreshed: relay.RefreshedFor(poll.DeckId) - refreshedAtOpen, Published: publisher.PublishedFor(poll.DeckId).Count - publishedAtOpen);
        await AdvanceAsync(TimeSpan.FromSeconds(2));
        await AdvanceAsync(TimeSpan.FromSeconds(2));

        // The publish is tried although the refresh failed. The next turn does both again, and no turn after it.
        afterTheClose.ShouldBe((refreshedFirst, publishedFirst));
        (relay.RefreshedFor(poll.DeckId) - refreshedAtOpen).ShouldBe(refreshed);
        (publisher.PublishedFor(poll.DeckId).Count - publishedAtOpen).ShouldBe(published);
        (await ClosedEntriesAsync(poll.DeckId)).ShouldHaveSingleItem().Summary.ShouldBe(TIMED_OUT);
    }

    [Test]
    public async Task Run_WhenOneRoundFails_ShouldStillCloseTheOthers()
    {
        // The failing round is due a second before the other, so it is taken first.
        var failing = await OpenWithLimitAsync();
        Clock.Advance(TimeSpan.FromSeconds(1));
        var other = await OpenWithLimitAsync();
        var failingRound = (await RoundAsync(failing)).Id;
        _hooks.FailOnce(failingRound);

        await AdvanceAsync(TimeSpan.FromSeconds(LIMIT + 2));
        var afterFirstTurn = (await RoundAsync(failing), await RoundAsync(other));
        await AdvanceAsync(TimeSpan.FromSeconds(2));
        var retried = await RoundAsync(failing);

        _hooks.Failures.ShouldBe(1);
        afterFirstTurn.Item1.ClosedAt.ShouldBeNull();
        afterFirstTurn.Item2.ClosedAt.ShouldNotBeNull();
        retried.ClosedAt.ShouldNotBeNull();
        (await ClosedEntriesAsync(failing.DeckId)).ShouldHaveSingleItem().Summary.ShouldBe(TIMED_OUT);
    }

    [Test]
    public async Task Start_WhenARoundRanOutWhileDown_ShouldCloseIt()
    {
        // Seeded without telling the host's service, whose clock doesn't move: only a service that starts now sees it.
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.LimitAsync(round.Id, LIMIT * 1000, Clock.GetUtcNow().AddMinutes(-5));
        using var restarted = new RoundDeadlines(
            Factory.Services.GetRequiredService<IServiceScopeFactory>(), Clock, NullLogger<RoundDeadlines>.Instance);
        var done = _hooks.NextDone(round.Id);

        await restarted.StartAsync(CancellationToken.None);
        await Bounded.AwaitAsync(done, "The close");
        await restarted.StopAsync(CancellationToken.None);

        (await RoundAsync(poll)).ClosedAt.ShouldNotBeNull();
    }

    [TestCase("close")]
    [TestCase("leave")]
    public async Task Run_WhenThePresenterClosesAsTheServiceWakes_ShouldLeaveTheRoundAlone(string how)
    {
        var poll = await OpenWithLimitAsync();
        var round = (await RoundAsync(poll)).Id;
        var gate = _hooks.Hold(round);
        var done = _hooks.NextDone(round);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT + 2));
        await gate.EnteredAsync();

        if (how == "close")
        {
            (await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/close", null)).EnsureSuccessStatusCode();
        }
        else
        {
            await MoveAsync(poll.DeckId, poll.OtherSlide);
        }
        var byHand = await RoundAsync(poll);
        gate.Release();
        await Bounded.AwaitAsync(done, "The close");

        byHand.ClosedAt.ShouldNotBeNull();
        (await RoundAsync(poll)).ClosedAt.ShouldBe(byHand.ClosedAt);
        (await ClosedEntriesAsync(poll.DeckId)).ShouldHaveSingleItem().Summary.ShouldBe("closed poll on slide 2 with 0 answers");
    }

    [Test]
    public async Task Run_WhenTheSessionEndedWithARoundRunning_ShouldHaveNothingToClose()
    {
        var poll = await OpenWithLimitAsync();
        (await Client.DeleteAsync($"/api/decks/{poll.DeckId}/live")).EnsureSuccessStatusCode();
        var ended = await RoundAsync(poll);

        await AdvanceAsync(TimeSpan.FromSeconds(LIMIT + 2));

        ended.ClosedAt.ShouldNotBeNull();
        (await RoundAsync(poll)).ClosedAt.ShouldBe(ended.ClosedAt);
        (await ClosedEntriesAsync(poll.DeckId)).ShouldHaveSingleItem();
    }

    [Test]
    public async Task CloseDue_WhenTheRoundIsNotDueYet_ShouldLeaveItOpen()
    {
        var poll = await OpenWithLimitAsync();
        var round = await RoundAsync(poll);
        await using var scope = Factory.Services.CreateAsyncScope();

        await scope.ServiceProvider.GetRequiredService<IPolls>().CloseDueAsync(round.Id);

        (await RoundAsync(poll)).ClosedAt.ShouldBeNull();
    }

    // Two instances find the same round due and are both held until both are about to close it, so both go for the lock.
    [Test]
    public async Task Run_WhenTwoServersWake_ShouldCloseItOnce()
    {
        var clock = new FakeTimeProvider(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));
        var hooks = new CloseHooks();
        await using var pods = await TwoInstances.StartAsync(clock, configureServices: services => HookCloses(services, hooks));
        string deck;
        await using (var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam))
        {
            deck = await DeckSeed.CreateDeckAsync(agent);
            await DeckSeed.AddSlideAsync(agent, deck, "poll", JsonSerializer.Serialize(new { question = PollSeed.QUESTION, options = PollSeed.OPTIONS }));
        }
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var live = await (await owner.PostAsync($"/api/decks/{deck}/live", null)).Content.ReadFromJsonAsync<JsonElement>();
        var session = Guid.Parse(live.GetProperty("sessionId").GetString()!);
        await using var scope = pods.B.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Polls.Where(p => p.DeckId == deck).ExecuteUpdateAsync(p => p.SetProperty(x => x.LimitSeconds, LIMIT));
        hooks.MeetBeforeClosing(2);
        (await owner.PostAsync($"/api/decks/{deck}/polls/1/open", null)).StatusCode.ShouldBe(HttpStatusCode.OK);
        var round = await db.PollRounds.AsNoTracking().Where(r => r.SessionId == session && r.Kind == PollKind.Slide).Select(r => r.Id).SingleAsync();
        var both = hooks.NextDone(round, times: 2);

        clock.Advance(TimeSpan.FromSeconds(LIMIT + 2));
        await Bounded.AwaitAsync(both, "Both closes");

        hooks.Errors.ShouldBeEmpty();
        var closed = await db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == round);
        closed.ClosedAt.ShouldNotBeNull();
        var entries = await db.ActivityEntries.AsNoTracking().Where(e => e.DeckId == deck && e.Summary.StartsWith("closed poll")).ToListAsync();
        entries.ShouldHaveSingleItem();
    }

    [Test]
    public async Task Clock_WhenItJumpsAnHour_ShouldRunOnce()
    {
        var source = new ScriptedSource();
        var clock = new FakeTimeProvider();
        await using var alone = await StartAloneAsync(clock, source);
        await source.RunAsync(1);

        clock.Advance(TimeSpan.FromHours(1));
        await source.RunAsync(2);
        // A turn asked for after the jump: any turn replayed for a skipped period would have run before it.
        alone.Deadlines.Changed();
        await source.RunAsync(3);

        source.Runs.ShouldBe(3);
    }

    [Test]
    public async Task Run_WhenADeadlineIsSooner_ShouldWakeForIt()
    {
        var clock = new TimerCountingClock(new FakeTimeProvider());
        var source = new ScriptedSource { Next = () => clock.GetUtcNow() + TimeSpan.FromSeconds(1) };
        await using var alone = await StartAloneAsync(clock, source);
        // The longest sleep and the deadline's.
        await clock.ArmedAsync(2);

        clock.Inner.Advance(TimeSpan.FromSeconds(1));
        await source.RunAsync(2);

        source.Runs.ShouldBe(2);
    }

    [Test]
    public async Task Run_WhenADeadlineStaysPast_ShouldWaitForTheNextTurn()
    {
        var clock = new TimerCountingClock(new FakeTimeProvider());
        var source = new ScriptedSource { Next = () => clock.GetUtcNow() - TimeSpan.FromSeconds(1) };
        await using var alone = await StartAloneAsync(clock, source);
        await clock.ArmedAsync(1);

        alone.Deadlines.Changed();
        await source.RunAsync(2);
        await clock.ArmedAsync(2);

        source.Runs.ShouldBe(2);
    }

    [Test]
    public async Task Run_WhenChangedDuringATurn_ShouldRunAgainAtOnce()
    {
        var gate = new Gate();
        gate.Arm("run");
        var source = new ScriptedSource { Body = () => gate.PassAsync("run") };
        await using var alone = await StartAloneAsync(new FakeTimeProvider(), source);
        await gate.EnteredAsync();

        alone.Deadlines.Changed();
        gate.Release();
        await source.RunAsync(2);

        source.Runs.ShouldBe(2);
    }

    [Test]
    public async Task Run_WhenOneSourceThrows_ShouldStillRunTheOthers()
    {
        var broken = new ScriptedSource { Body = () => throw new InvalidOperationException("A source that fails.") };
        var working = new ScriptedSource();

        await using var alone = await StartAloneAsync(new FakeTimeProvider(), broken, working);

        await working.RunAsync(1);
        broken.Runs.ShouldBe(1);
    }

    [Test]
    public async Task Stop_WhenARoundIsDue_ShouldNotHang()
    {
        var never = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var source = new ScriptedSource { Body = () => never.Task };
        var alone = await StartAloneAsync(new FakeTimeProvider(), source);
        await source.RunAsync(1);
        using var shutdown = new CancellationTokenSource();

        var stopping = alone.Deadlines.StopAsync(shutdown.Token);
        var waitedForTheTurn = !stopping.IsCompleted;
        await shutdown.CancelAsync();
        await Bounded.AwaitAsync(stopping, "The stop");

        waitedForTheTurn.ShouldBeTrue();
        never.SetResult();
        await alone.DisposeAsync();
    }

    private async Task<SeededPoll> OpenWithLimitAsync()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Limit = LIMIT });
        (await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/open", null)).EnsureSuccessStatusCode();
        return poll;
    }

    private async Task AdvanceAsync(TimeSpan by)
    {
        Clock.Advance(by);
        await _probe.TurnAsync(Clock.GetUtcNow());
    }

    private async Task<PollRound> RoundAsync(SeededPoll poll)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking()
            .SingleAsync(r => r.SessionId == poll.SessionId && r.Kind == PollKind.Slide);
    }

    private async Task<List<ActivityEntryRow>> ClosedEntriesAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().ActivityEntries.AsNoTracking()
            .Where(e => e.DeckId == deckId && e.Summary.StartsWith("closed poll"))
            .ToListAsync();
    }

    private static async Task<Alone> StartAloneAsync(TimeProvider clock, params IRoundDeadlineSource[] sources)
    {
        var services = new ServiceCollection();
        foreach (var source in sources)
        {
            services.AddSingleton(source);
        }
        var provider = new DefaultServiceProviderFactory().CreateServiceProvider(services);
        var deadlines = new RoundDeadlines(provider.GetRequiredService<IServiceScopeFactory>(), clock, NullLogger<RoundDeadlines>.Instance);
        await deadlines.StartAsync(CancellationToken.None);
        return new Alone((ServiceProvider)provider, deadlines);
    }

    private static void HookCloses(IServiceCollection services, CloseHooks hooks)
    {
        var registered = services.Last(d => d.ServiceType == typeof(IPolls));
        services.Remove(registered);
        services.AddScoped<IPolls>(provider => new HookedPolls((IPolls)ActivatorUtilities.CreateInstance(provider, registered.ImplementationType!), hooks));
    }

    private sealed record Alone(ServiceProvider Provider, RoundDeadlines Deadlines) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            await Deadlines.StopAsync(CancellationToken.None);
            Deadlines.Dispose();
            await Provider.DisposeAsync();
        }
    }

    private sealed class ScriptedSource : IRoundDeadlineSource
    {
        private readonly Lock _gate = new();
        private readonly List<(int Count, TaskCompletionSource Reached)> _waiters = [];

        public Func<Task> Body { get; init; } = () => Task.CompletedTask;

        public Func<DateTimeOffset?> Next { get; init; } = () => null;

        public int Runs { get; private set; }

        public Task<DateTimeOffset?> NextAsync() => Task.FromResult(Next());

        public Task RunDueAsync(DateTimeOffset now)
        {
            lock (_gate)
            {
                Runs++;
                _waiters.RemoveAll(w => w.Count <= Runs && w.Reached.TrySetResult());
            }
            return Body();
        }

        public async Task RunAsync(int count)
        {
            var reached = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            lock (_gate)
            {
                if (Runs >= count)
                {
                    return;
                }
                _waiters.Add((count, reached));
            }
            await Bounded.AwaitAsync(reached.Task, $"Run {count}", Gate.DefaultLimit);
        }
    }

    // A fake clock that counts the timers armed on it, so a test moves it only once the service is asleep.
    private sealed class TimerCountingClock(FakeTimeProvider inner) : TimeProvider
    {
        private readonly SemaphoreSlim _armed = new(0);
        private int _seen;

        public FakeTimeProvider Inner => inner;

        public override DateTimeOffset GetUtcNow() => inner.GetUtcNow();

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var timer = inner.CreateTimer(callback, state, dueTime, period);
            _armed.Release();
            return timer;
        }

        // Waits until count timers have been armed since the clock was made. Counts of one test only go up.
        public async Task ArmedAsync(int count)
        {
            for (; _seen < count; _seen++)
            {
                await Bounded.AwaitAsync(_armed.WaitAsync(), $"Arming timer {_seen + 1}", Gate.DefaultLimit);
            }
        }
    }

    // What a test does to the service's closes: hold one, fail one once, make two meet, and hear when one is done.
    private sealed class CloseHooks
    {
        private readonly Lock _gate = new();
        private readonly Dictionary<Guid, Gate> _held = [];
        private readonly HashSet<Guid> _failOnce = [];
        private readonly List<(Guid Round, int Left, TaskCompletionSource Done)> _waiters = [];
        private TaskCompletionSource? _meeting;
        private int _expected;
        private int _arrived;
        private int _failures;

        private readonly ConcurrentQueue<Exception> _errors = new();

        public IReadOnlyCollection<Exception> Errors => _errors;

        public void Failed(Exception error) => _errors.Enqueue(error);

        public int Failures => Volatile.Read(ref _failures);

        public Gate Hold(Guid round)
        {
            var gate = new Gate();
            gate.Arm(round.ToString());
            lock (_gate)
            {
                _held[round] = gate;
            }
            return gate;
        }

        public void FailOnce(Guid round)
        {
            lock (_gate)
            {
                _failOnce.Add(round);
            }
        }

        public void MeetBeforeClosing(int count)
        {
            lock (_gate)
            {
                _expected = count;
                _arrived = 0;
                _meeting = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            }
        }

        public Task NextDone(Guid round, int times = 1)
        {
            var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            lock (_gate)
            {
                _waiters.Add((round, times, done));
            }
            return done.Task;
        }

        public void Reset()
        {
            lock (_gate)
            {
                foreach (var gate in _held.Values)
                {
                    gate.Release();
                }
                _held.Clear();
                _failOnce.Clear();
            }
        }

        public async Task BeforeAsync(Guid round)
        {
            Gate? held;
            Task? meeting = null;
            lock (_gate)
            {
                if (_failOnce.Remove(round))
                {
                    _failures++;
                    throw new InvalidOperationException("A test failed this close.");
                }
                held = _held.GetValueOrDefault(round);
                if (_meeting != null)
                {
                    if (++_arrived == _expected)
                    {
                        _meeting.TrySetResult();
                    }
                    meeting = _meeting.Task;
                }
            }
            if (held != null)
            {
                await held.PassAsync(round.ToString());
            }
            if (meeting != null)
            {
                await Bounded.AwaitAsync(meeting, "The second close");
            }
        }

        public void After(Guid round)
        {
            lock (_gate)
            {
                for (var i = _waiters.Count - 1; i >= 0; i--)
                {
                    var waiter = _waiters[i];
                    if (waiter.Round != round)
                    {
                        continue;
                    }
                    if (waiter.Left == 1)
                    {
                        waiter.Done.TrySetResult();
                        _waiters.RemoveAt(i);
                    }
                    else
                    {
                        _waiters[i] = waiter with { Left = waiter.Left - 1 };
                    }
                }
            }
        }
    }

    // The app's relay, which fails the next refresh of a deck that is marked.
    private sealed class FailingRelay(IAudienceRelay inner, ConcurrentDictionary<string, bool> fails) : IAudienceRelay
    {
        public Task<AudienceState?> CurrentAsync(string deckId, string? language) => inner.CurrentAsync(deckId, language);

        public Task StartedAsync(string deckId) => inner.StartedAsync(deckId);

        public Task EndedAsync(string deckId) => inner.EndedAsync(deckId);

        public Task RefreshAsync(string deckId)
            => fails.TryRemove(deckId, out _) ? Task.FromException(new InvalidOperationException("A test failed this refresh.")) : inner.RefreshAsync(deckId);
    }

    private sealed class FailingPublisher(IPollPublisher inner, ConcurrentDictionary<string, bool> fails) : IPollPublisher
    {
        public Task PublishAsync(string deckId, int slide)
            => fails.TryRemove(deckId, out _) ? Task.FromException(new InvalidOperationException("A test failed this publish.")) : inner.PublishAsync(deckId, slide);
    }

    private sealed class HookedPolls(IPolls inner, CloseHooks hooks) : IPolls
    {
        public async Task<bool> CloseDueAsync(Guid roundId)
        {
            await hooks.BeforeAsync(roundId);
            try
            {
                return await inner.CloseDueAsync(roundId);
            }
            catch (Exception ex)
            {
                hooks.Failed(ex);
                throw;
            }
            finally
            {
                hooks.After(roundId);
            }
        }

        public Task AnnounceClosedAsync(Guid roundId) => inner.AnnounceClosedAsync(roundId);

        public Task<PollControlView> OpenAsync(string deckId, int slide) => inner.OpenAsync(deckId, slide);

        public Task<PollControlView> CloseAsync(string deckId, int slide) => inner.CloseAsync(deckId, slide);

        public Task<PollControlView> RevealAsync(string deckId, int slide) => inner.RevealAsync(deckId, slide);

        public Task<PollControlView> ShowAnswerAsync(string deckId, int slide) => inner.ShowAnswerAsync(deckId, slide);

        public Task<PollControlView> NewRoundAsync(string deckId, int slide) => inner.NewRoundAsync(deckId, slide);

        public Task<PollControlView> ReopenAsync(string deckId, int slide) => inner.ReopenAsync(deckId, slide);

        public Task<PollControlView> AddTimeAsync(string deckId, int slide, int? seconds) => inner.AddTimeAsync(deckId, slide, seconds);

        public Task<PollControlView?> ControlAsync(string deckId, int slide) => inner.ControlAsync(deckId, slide);

        public Task EndSessionAsync(string deckId, Guid sessionId) => inner.EndSessionAsync(deckId, sessionId);
    }
}
