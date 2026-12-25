using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Qa.Contracts;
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

    // B reads an open tally and is held there, with the lock poll-publish:<deck id> taken. The close on A reaches the same lock and
    // waits for it. B's stale open frames are then held on their way to the hub (its relay's send): the publisher keeps the lock
    // until that send has completed, so the close cannot overtake them. The order is read from markers, with no waiting for
    // something not to happen: the lock watch records when the close is granted the lock, the held send records when the open
    // frames have been sent, and the close must be granted after them. Poll events that went through PublishAsync (no wait for
    // the send) fail the test. What the owner's real hub connection receives ends on the close's frames, with no open frame
    // after them.
    [Test]
    public async Task Close_WhenATallyIsPublishingOnTheOtherInstance_ShouldBeTheLastPollMessage()
    {
        var held = new Gate();
        var sending = new Gate();
        var order = new ConcurrentQueue<string>();
        var closeWaiting = new CloseWatch(order);
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            services.Decorate<ILiveLocks>((_, inner) => new WatchedLocks(inner, closeWaiting));
            DecorateRegistered<IAudienceEvents>(services, (_, inner) => new SlowSendEvents(inner, sending, order));
            DecorateRegistered<IPollTallies>(services, (_, inner) => new HoldingTallies(inner, held));
        });
        var poll = await SeedAsync(pods);
        await using var owner = await HubReceiver.StartAsync(pods.A.Factory, TestUser.Sam);
        await owner.Connection.InvokeAsync("WatchAudience", poll.Deck);
        var publishing = Task.Run(() =>
        {
            HoldingTallies.Holds.Value = true;
            held.Arm(poll.Round);
            return pods.B.Services.GetRequiredService<IPollPublisher>().PublishAsync(poll.Deck, POLL_SLIDE);
        });
        await held.EnteredAsync();

        using var presenter = pods.A.ClientFor(TestUser.Sam);
        closeWaiting.Watch();
        var closing = presenter.PostAsync($"/api/decks/{poll.Deck}/polls/{POLL_SLIDE}/close", null);
        var first = await WithinAsync(Task.WhenAny(closeWaiting.Reached.Task, closing));
        if (first == closing)
        {
            // The close finished without reaching the lock: say why instead of timing out.
            var done = await closing;
            throw new InvalidOperationException($"The close finished ({done.StatusCode}) without asking for the publish lock: {await done.Content.ReadAsStringAsync()}");
        }
        sending.Arm("open");
        held.Release();
        await sending.EnteredAsync();
        // B's open frames are held in its relay, so the lock is still B's and the close is still waiting for it.
        sending.Release();
        (await WithinAsync(closing)).EnsureSuccessStatusCode();
        await WithinAsync(publishing);

        var seen = order.ToArray();
        seen.ShouldNotContain(SlowSendEvents.PUBLISHED_WITHOUT_SEND, "a poll event went through PublishAsync, so the lock is not held until it is sent");
        var lastOpenSent = Array.LastIndexOf(seen, SlowSendEvents.OPEN_SENT);
        var closeGranted = Array.IndexOf(seen, CloseWatch.CLOSE_GRANTED);
        lastOpenSent.ShouldBeGreaterThanOrEqualTo(0, $"the held open send never completed: {string.Join(",", seen)}");
        closeGranted.ShouldBeGreaterThan(lastOpenSent, $"the close was granted the publish lock before the open frames were sent: {string.Join(",", seen)}");

        // The contract's name (C9), spelled out: the close and B's publish must queue on one lock, which only a shared name does.
        closeWaiting.AllAskedFor($"poll-publish:{poll.Deck}").ShouldBeTrue();

        var frames = await PollFramesUntilMarkersAsync(owner, pods, poll.Deck);
        frames.ShouldNotBeEmpty();
        frames[^1].Type.ShouldBe("pollControl");
        frames[^1].Phase.ShouldBe("closed");
        var firstClosed = frames.FindIndex(f => f.Phase == "closed");
        frames.Skip(firstClosed).ShouldAllBe(f => f.Phase == "closed", $"frames: {string.Join(",", frames.Select(f => $"{f.Type}:{f.Phase}"))}");
    }

    // A moves the presenter onto the non-poll slide, and the poll is closed there. B's first move goes straight to the closed poll:
    // B has seen nothing of its own, so only the arrival state A recorded tells it the presenter came from another slide, and
    // that is what reopens the poll, once.
    [Test]
    public async Task Arrival_WhenPresenterMovesOnInstanceBAfterInstanceA_ShouldReopenOnce()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var poll = await SeedAsync(pods);
        var presenter = await ConnectAsync(pods.A);
        var phone = await ConnectAsync(pods.B);
        await presenter.JoinAsync(poll.Deck, "k-presenter");
        await phone.JoinAsync(poll.Deck, "k-phone", role: "phone");
        await presenter.UpdateAsync(poll.Deck, slide: 1, step: 0);
        if (await PhaseAsync(pods.A, poll) == PollPhase.Open)
        {
            using var owner = pods.A.ClientFor(TestUser.Sam);
            (await owner.PostAsync($"/api/decks/{poll.Deck}/polls/{POLL_SLIDE}/close", null)).EnsureSuccessStatusCode();
        }
        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Closed);

        await phone.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 0);

        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Open);
        await using var scope = pods.A.Services.CreateAsyncScope();
        var rounds = await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking()
            .Where(r => r.SessionId == poll.Session && r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt == null).CountAsync();
        rounds.ShouldBe(1);
    }

    // A records slide 1 and its arrival rule is held, then A's lease on poll-arrival:<deck id> lapses. B records and applies the
    // presenter's move back onto the poll, then A's stale arrival (slide 1) closes the poll the presenter is standing on. The
    // observer reads the recorded slide again after its arrival and applies B's, so the poll ends open.
    [Test]
    public async Task Arrival_WhenTheLeaseLapsesAndANewerArrivalLands_ShouldEndOnTheNewerOne()
    {
        var held = new Gate();
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            services.Decorate<ILiveLocks>((_, inner) => new LapsingLocks(inner));
            services.RemoveAll<IPollArrival>();
            services.AddTransient<IPollArrival>(sp => new GatedArrival(ActivatorUtilities.CreateInstance<PollArrival>(sp), held));
        });
        var poll = await SeedAsync(pods);
        var presenter = await ConnectAsync(pods.A);
        var phone = await ConnectAsync(pods.B);
        await presenter.JoinAsync(poll.Deck, "k-presenter");
        await phone.JoinAsync(poll.Deck, "k-phone", role: "phone");
        await presenter.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 0);
        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Open);

        held.Arm("1");
        var stale = presenter.UpdateAsync(poll.Deck, slide: 1, step: 0);
        await held.EnteredAsync();
        await ((LapsingLocks)pods.A.Services.GetRequiredService<ILiveLocks>()).LapseAsync($"poll-arrival:{poll.Deck}");
        await WithinAsync(phone.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 0));
        held.Release();
        await WithinAsync(stale);

        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Open);
    }

    // The presenter leaves the poll and it is closed. Moving back onto it starts an arrival on A that would reopen it (the
    // presenter moved onto it), and that arrival is held while its lease lapses. B records and applies the presenter's next
    // state on the same slide, which has nothing to do (the poll stays closed, as a Close pressed there holds). The held
    // arrival then finishes late: its generation is no longer the current one, so it does nothing and the poll stays closed.
    [Test]
    public async Task Arrival_WhenNewerSlideIsClosedBeforeStaleArrivalFinishes_ShouldStayClosed()
    {
        var held = new Gate();
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            services.Decorate<ILiveLocks>((_, inner) => new LapsingLocks(inner));
            services.RemoveAll<IPollArrival>();
            services.AddTransient<IPollArrival>(sp => new GatedArrival(ActivatorUtilities.CreateInstance<PollArrival>(sp), held));
        });
        var poll = await SeedAsync(pods);
        var presenter = await ConnectAsync(pods.A);
        var phone = await ConnectAsync(pods.B);
        await presenter.JoinAsync(poll.Deck, "k-presenter");
        await phone.JoinAsync(poll.Deck, "k-phone", role: "phone");
        await presenter.UpdateAsync(poll.Deck, slide: 1, step: 0);
        if (await PhaseAsync(pods.A, poll) == PollPhase.Open)
        {
            using var owner = pods.A.ClientFor(TestUser.Sam);
            (await owner.PostAsync($"/api/decks/{poll.Deck}/polls/{POLL_SLIDE}/close", null)).EnsureSuccessStatusCode();
        }
        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Closed);

        held.Arm(POLL_SLIDE.ToString());
        var stale = presenter.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 0);
        await held.EnteredAsync();
        await ((LapsingLocks)pods.A.Services.GetRequiredService<ILiveLocks>()).LapseAsync($"poll-arrival:{poll.Deck}");
        await WithinAsync(phone.UpdateAsync(poll.Deck, slide: POLL_SLIDE, step: 1));
        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Closed);
        held.Release();
        await WithinAsync(stale);

        (await PhaseAsync(pods.A, poll)).ShouldBe(PollPhase.Closed);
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

    private sealed record PollFrame(string Type, string? Phase);

    // The poll frames the owner receives until a marker from each pod has arrived: a pod's sends reach the owner in order, so what
    // either pod sent before its marker has arrived by then.
    private static async Task<List<PollFrame>> PollFramesUntilMarkersAsync(HubReceiver owner, TwoInstances pods, string deck)
    {
        await Task.WhenAll(new[] { pods.A, pods.B }.Select((pod, index) => pod.Services.GetRequiredService<IAudienceEvents>()
            .PublishDeliveredAsync(new ReactionsBurst(deck, index + 1, new ReactionCounts(1, 0, 0, 0, 0)))));
        var frames = new List<PollFrame>();
        var markers = new HashSet<int>();
        while (markers.Count < 2)
        {
            var next = await owner.NextAudienceAsync();
            switch (next.GetProperty("type").GetString())
            {
                case "pollControl":
                    frames.Add(new PollFrame("pollControl", next.GetProperty("control").GetProperty("phase").GetString()));
                    break;
                case "pollTally":
                    frames.Add(new PollFrame("pollTally", null));
                    break;
                case "reactions":
                    markers.Add(next.GetProperty("slide").GetInt32());
                    break;
            }
        }
        return frames;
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

    // Holds the armed kind of poll frame on its way from this pod's bus to the relay's hub send, once.
    private sealed class SlowSendEvents(IAudienceEvents inner, Gate gate, ConcurrentQueue<string> order) : IAudienceEvents
    {
        public const string OPEN_SENT = "open-sent";

        public const string PUBLISHED_WITHOUT_SEND = "poll-event-published-without-send";

        // The publisher must use PublishDeliveredAsync for poll events, which is what keeps its lock until they are sent.
        public Task PublishAsync(AudienceEvent audienceEvent)
        {
            if (audienceEvent is PollControl or PollTally)
            {
                order.Enqueue(PUBLISHED_WITHOUT_SEND);
                throw new InvalidOperationException($"{audienceEvent.GetType().Name} went through PublishAsync, not PublishDeliveredAsync");
            }
            return inner.PublishAsync(audienceEvent);
        }

        public Task PublishDeliveredAsync(AudienceEvent audienceEvent) => inner.PublishDeliveredAsync(audienceEvent);

        public IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler) => inner.Subscribe(deckId, async audienceEvent =>
        {
            if (audienceEvent is PollControl { Control.Phase: PollPhase.Open })
            {
                await gate.PassAsync("open");
            }
            await handler(audienceEvent);
            if (audienceEvent is PollControl { Control.Phase: PollPhase.Open })
            {
                order.Enqueue(OPEN_SENT);
            }
        });
    }

    // Holds the arrival rule for the slide the gate is armed for, once, as a pod paused in the middle of it.
    private sealed class GatedArrival(IPollArrival inner, Gate gate) : IPollArrival
    {
        public async Task ArrivedAsync(string deckId, int slide, bool moved, Func<Task<bool>>? isCurrent = null)
        {
            await gate.PassAsync(slide.ToString());
            await inner.ArrivedAsync(deckId, slide, moved, isCurrent);
        }
    }

    // Locks whose lease the test can take from its holder while the holder is paused: the lock is free for another pod, and the
    // holder's own release later does nothing.
    private sealed class LapsingLocks(ILiveLocks inner) : ILiveLocks
    {
        private readonly ConcurrentDictionary<string, Lease> _held = new();

        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            var lease = new Lease(await inner.AcquireAsync(name, ct));
            _held[name] = lease;
            return lease;
        }

        public ValueTask LapseAsync(string name) => _held[name].DisposeAsync();

        private sealed class Lease(IAsyncDisposable real) : IAsyncDisposable
        {
            private IAsyncDisposable? _real = real;

            public ValueTask DisposeAsync() => Interlocked.Exchange(ref _real, null)?.DisposeAsync() ?? ValueTask.CompletedTask;
        }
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

        public Task<QuestionCounts> ReadQuestionAsync(string roundId, IQuestionType type, QuestionAsk ask, int textCount, bool withDots)
            => inner.ReadQuestionAsync(roundId, type, ask, textCount, withDots);

        public IDisposable Changed(Func<PollRoundRef, Task> handler) => inner.Changed(handler);
    }

    // Reports the first ask for a poll-publish lock after Watch(): the close on A, which reaches the lock B's publish holds.
    private sealed class CloseWatch(ConcurrentQueue<string> order)
    {
        public const string CLOSE_GRANTED = "close-granted";

        private volatile bool _watching;

        public TaskCompletionSource<bool> Reached { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        // The names of the poll-publish locks asked for since Watch(), in order.
        private readonly ConcurrentQueue<string> _names = new();

        public bool AllAskedFor(string expected) => !_names.IsEmpty && _names.All(name => name == expected);

        public void Watch() => _watching = true;

        // True when this ask is one the watch records (a poll-publish lock asked for after Watch()).
        public bool Asked(string name)
        {
            if (!_watching || !name.StartsWith("poll-publish:", StringComparison.Ordinal))
            {
                return false;
            }
            _names.Enqueue(name);
            Reached.TrySetResult(true);
            return true;
        }

        public void Granted() => order.Enqueue(CLOSE_GRANTED);
    }

    private sealed class WatchedLocks(ILiveLocks inner, CloseWatch watch) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            var asked = watch.Asked(name);
            var lease = await inner.AcquireAsync(name, ct);
            if (asked)
            {
                watch.Granted();
            }
            return lease;
        }
    }
}
