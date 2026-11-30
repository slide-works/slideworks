using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Polls as two pods serve them: hosts A and B on one database and one Redis prefix (TwoInstances). Guests answer on either
// pod, and each pod's tally is counted from the database (D18). The publish gate (lock poll-publish:<deck id>) and the
// arrival state (poll-arrival:<deck id>) are shared. The deck, its poll and the guests are made through the public routes.
[TestFixture]
[CancelAfter(120000)]
public class PollsAcrossInstancesTests
{
    private const int POLL_SLIDE = 2;

    private const int OPTIONS = 3;

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    private readonly List<IAsyncDisposable> _open = [];

    [TearDown]
    public async Task CloseAsync()
    {
        foreach (var open in _open)
        {
            await open.DisposeAsync();
        }
        _open.Clear();
    }

    [Test]
    public async Task Tally_WhenGuestsAnswerOnBothInstances_ShouldCountEveryAnswerOnce()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var poll = await SeedAsync(pods);

        for (var i = 0; i < 10; i++)
        {
            (await AnswerAsync(i % 2 == 0 ? pods.A : pods.B, poll, GuestCookie.NewId(), i % OPTIONS)).StatusCode.ShouldBe(HttpStatusCode.OK);
        }

        var onA = await pods.A.Services.GetRequiredService<IPollTallies>().ReadAsync(poll.Round, OPTIONS);
        var onB = await pods.B.Services.GetRequiredService<IPollTallies>().ReadAsync(poll.Round, OPTIONS);
        onA.Answered.ShouldBe(10);
        onA.Counts.ShouldBe([4, 3, 3]);
        onB.Answered.ShouldBe(onA.Answered);
        onB.Counts.ShouldBe(onA.Counts);
    }

    [Test]
    public async Task Tally_WhenAnAnswerChangesOnInstanceB_ShouldMoveTheCountOnInstanceA()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var poll = await SeedAsync(pods);
        var guest = GuestCookie.NewId();
        (await AnswerAsync(pods.B, poll, guest, 0)).StatusCode.ShouldBe(HttpStatusCode.OK);
        var before = await pods.A.Services.GetRequiredService<IPollTallies>().ReadAsync(poll.Round, OPTIONS);

        (await AnswerAsync(pods.B, poll, guest, 2, revision: 1)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var after = await pods.A.Services.GetRequiredService<IPollTallies>().ReadAsync(poll.Round, OPTIONS);
        before.Counts.ShouldBe([1, 0, 0]);
        after.Answered.ShouldBe(1);
        after.Counts.ShouldBe([0, 0, 1]);
    }

    // B reads an open tally and is held there, with the lock poll-publish:<deck id> taken. The close on A reaches the same lock
    // and waits for it, so B's stale tally goes out first and the close's events are the last poll messages for the deck.
    [Test]
    public async Task Close_WhenATallyIsPublishingOnTheOtherInstance_ShouldBeTheLastPollMessage()
    {
        var held = new Gate();
        var closeWaiting = new CloseWatch();
        var sent = new List<AudienceEvent>();
        void Record(IServiceCollection services) => DecorateRegistered<IAudienceEvents>(services, (_, inner) => new RecordingEvents(inner, sent));
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            Record(services);
            DecorateRegistered<IPollTallies>(services, (_, inner) => new HoldingTallies(inner, held));
            services.Decorate<ILiveLocks>((_, inner) => new WatchedLocks(inner, closeWaiting));
        });
        var poll = await SeedAsync(pods);
        (await AnswerAsync(pods.A, poll, GuestCookie.NewId(), 1)).StatusCode.ShouldBe(HttpStatusCode.OK);
        lock (sent)
        {
            sent.Clear();
        }
        var publishing = Task.Run(() =>
        {
            HoldingTallies.Holds.Value = true;
            held.Arm(poll.Round);
            return pods.B.Services.GetRequiredService<IPollPublisher>().PublishAsync(poll.Deck, POLL_SLIDE);
        });
        await held.EnteredAsync();

        using var owner = pods.A.ClientFor(TestUser.Sam);
        closeWaiting.Watch();
        var closing = owner.PostAsync($"/api/decks/{poll.Deck}/polls/{POLL_SLIDE}/close", null);
        var first = await WithinAsync(Task.WhenAny(closeWaiting.Reached.Task, closing));
        if (first == closing)
        {
            // The close finished without reaching the lock: say why instead of timing out.
            var done = await closing;
            throw new InvalidOperationException($"The close finished ({done.StatusCode}) without asking for the publish lock: {await done.Content.ReadAsStringAsync()}");
        }
        held.Release();
        (await WithinAsync(closing)).EnsureSuccessStatusCode();
        await WithinAsync(publishing);

        // The contract's name (C9), spelled out: the close and B's publish must queue on one lock, which only a shared name does.
        closeWaiting.AllAskedFor($"poll-publish:{poll.Deck}").ShouldBeTrue();

        PollEvents(sent).Last().ShouldBeOfType<PollTally>().Round.ShouldBe(poll.Round);
        var controls = PollEvents(sent).OfType<PollControl>().ToList();
        controls[^1].Control.Phase.ShouldBe(PollPhase.Closed);
        controls.Take(controls.Count - 1).ShouldAllBe(c => c.Control.Phase == PollPhase.Open);
    }

    // A moves the presenter onto the poll (it opens), B moves it away and back. B did not see A's move itself: the arrival state
    // is shared, so B knows the presenter was on the poll when it moves off (closes it) and on again (reopens it, once).
    [Test]
    public async Task Arrival_WhenPresenterMovesOnInstanceBAfterInstanceA_ShouldReopenOnce()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var poll = await SeedAsync(pods);
        var presenter = await ConnectAsync(pods.A);
        var phone = await ConnectAsync(pods.B);
        await presenter.JoinAsync(poll.Deck, "k-presenter");
        await phone.JoinAsync(poll.Deck, "k-phone", role: "phone");
        await presenter.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 0);
        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Open);

        await phone.UpdateAsync(poll.Deck, slide: 1, step: 0);
        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Closed);
        await phone.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 0);

        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Open);
        await using var scope = pods.A.Services.CreateAsyncScope();
        var rounds = await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking()
            .Where(r => r.SessionId == poll.Session && r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt == null).CountAsync();
        rounds.ShouldBe(1);
    }

    // Services the app registers by type (Agoda.IoC) have no factory for ServiceDecoration to wrap: build the registered type
    // and wrap that.
    private static void DecorateRegistered<T>(IServiceCollection services, Func<IServiceProvider, T, T> wrap)
        where T : class
    {
        var registered = services.Last(d => d.ServiceType == typeof(T));
        services.Remove(registered);
        services.AddSingleton(sp => wrap(sp, (T)(registered.ImplementationFactory?.Invoke(sp) ?? ActivatorUtilities.CreateInstance(sp, registered.ImplementationType!))));
    }

    // The task's result, failing the test when it does not come within Gate.DefaultLimit rather than hanging it.
    private static async Task<T> WithinAsync<T>(Task<T> task)
    {
        (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit, CancellationToken.None))).ShouldBeSameAs(task, $"no result within {Gate.DefaultLimit}");
        return await task;
    }

    private static async Task WithinAsync(Task task)
    {
        (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit, CancellationToken.None))).ShouldBeSameAs(task, $"not done within {Gate.DefaultLimit}");
        await task;
    }

    private static IEnumerable<AudienceEvent> PollEvents(List<AudienceEvent> sent)
    {
        lock (sent)
        {
            return [.. sent.Where(e => e is PollControl or PollTally)];
        }
    }

    private static async Task<PollPhase> PhaseAsync(TwoInstances.Instance instance, SeededTwoPodPoll poll)
    {
        await using var scope = instance.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IPolls>().ControlAsync(poll.Deck, POLL_SLIDE))!.Phase;
    }

    private async Task<PresentationStates> ConnectAsync(TwoInstances.Instance instance)
    {
        var connection = await PresentationStates.ConnectAsync(instance.Factory, TestUser.Sam);
        _open.Add(connection);
        return connection;
    }

    // A live deck with a quote and an on-arrival poll slide, its poll open, made on A as the owner would. Guests are seated on the
    // shared roster when they answer.
    private static async Task<SeededTwoPodPoll> SeedAsync(TwoInstances pods)
    {
        string deck;
        await using (var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam))
        {
            deck = await DeckSeed.CreateDeckAsync(agent);
            await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
            await DeckSeed.AddSlideAsync(agent, deck, "poll", JsonSerializer.Serialize(new { question = PollSeed.QUESTION, options = PollSeed.OPTIONS }));
        }
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var live = await (await owner.PostAsync($"/api/decks/{deck}/live", null)).Content.ReadFromJsonAsync<JsonElement>();
        var session = Guid.Parse(live.GetProperty("sessionId").GetString()!);
        var code = live.GetProperty("code").GetString()!;
        (await owner.PostAsync($"/api/decks/{deck}/polls/{POLL_SLIDE}/open", null)).EnsureSuccessStatusCode();
        await using var scope = pods.A.Services.CreateAsyncScope();
        var round = await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking()
            .Where(r => r.SessionId == session && r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt == null).Select(r => r.Id).SingleAsync();
        return new SeededTwoPodPoll(deck, session, code, round.ToString());
    }

    // PUT /api/join/{code}/poll/answer as this guest on this instance, once the guest is on the shared roster.
    private static async Task<HttpResponseMessage> AnswerAsync(TwoInstances.Instance instance, SeededTwoPodPoll poll, string guest, int pick, int revision = 0)
    {
        // The seat is also placed in the primary language's group, as a real connection's join does, so the feed's regroup has
        // nothing to move: no pod owns this connection id, and moving it would wait on the backplane for an ack that never comes.
        var roster = instance.Services.GetRequiredService<IAudienceRoster>();
        await roster.JoinAsync(poll.Deck, poll.Session.ToString(), guest, $"connection-{guest}");
        await roster.PlaceAsync($"connection-{guest}", TranslationSettings.Default.Primary, poll.Deck);
        using var http = instance.Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });
        var message = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{poll.Code}/poll/answer") { Content = JsonContent.Create(new AnswerRequest(poll.Round, [pick], revision)) };
        message.Headers.Add("Origin", TestAppFactory.PUBLIC_URL);
        message.Headers.Add("Cookie", $"{GuestCookie.NAME}={guest}");
        return await http.SendAsync(message);
    }

    private sealed record SeededTwoPodPoll(string Deck, Guid Session, string Code, string Round);

    // Records every event the pod publishes, in order.
    private sealed class RecordingEvents(IAudienceEvents inner, List<AudienceEvent> sent) : IAudienceEvents
    {
        public async Task PublishAsync(AudienceEvent audienceEvent)
        {
            lock (sent)
            {
                sent.Add(audienceEvent);
            }
            await inner.PublishAsync(audienceEvent);
        }

        public IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler) => inner.Subscribe(deckId, handler);
    }

    // Holds the armed round's read after it has counted, so the publisher on this pod keeps its lock with a tally that is about to
    // be stale.
    private sealed class HoldingTallies(IPollTallies inner, Gate gate) : IPollTallies
    {
        // Set by the test around the one publish it holds, so a pump's publish for the earlier answer never takes the gate.
        public static readonly AsyncLocal<bool> Holds = new();

        public Task ApplyAsync(PollRoundRef round, IReadOnlyList<int> oldPicks, IReadOnlyList<int> newPicks, bool hadText = false, bool hasText = false)
            => inner.ApplyAsync(round, oldPicks, newPicks, hadText, hasText);

        public async Task<PollCounts> ReadAsync(string roundId, int optionCount)
        {
            var counts = await inner.ReadAsync(roundId, optionCount);
            if (Holds.Value)
            {
                await gate.PassAsync(roundId);
            }
            return counts;
        }

        public IDisposable Changed(Func<PollRoundRef, Task> handler) => inner.Changed(handler);
    }

    // Reports the first ask for a poll-publish lock after Watch(): the close on A, which reaches the lock B's publish holds.
    private sealed class CloseWatch
    {
        private volatile bool _watching;

        public TaskCompletionSource<bool> Reached { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        // The names of the poll-publish locks asked for since Watch(), in order.
        private readonly ConcurrentQueue<string> _names = new();

        public bool AllAskedFor(string expected) => !_names.IsEmpty && _names.All(name => name == expected);

        public void Watch() => _watching = true;

        public void Asked(string name)
        {
            if (_watching && name.StartsWith("poll-publish:", StringComparison.Ordinal))
            {
                _names.Enqueue(name);
                Reached.TrySetResult(true);
            }
        }
    }

    private sealed class WatchedLocks(ILiveLocks inner, CloseWatch watch) : ILiveLocks
    {
        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            watch.Asked(name);
            return inner.AcquireAsync(name, ct);
        }
    }
}
